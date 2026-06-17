import { getJob, saveJob } from '../jobs';
import { ROUTING_CONFIG, ModelRoute } from '../config/routing';
import { callGateway, GatewayResponse } from '../gateway/client';
import { validateIntent, validateSchema, validateAppSpec, ValidationResult, ValidationError } from '../validation/engine';
import { repairStageOutput } from '../repair/engine';
import { AppIntent, DataSchema, AppSpec, Job, RepairLogEntry } from '../types/schemas';

// Light-weight SSE event broadcaster
type PipelineListener = (jobId: string, event: string, payload: any) => void;
const pipelineListeners = new Set<PipelineListener>();

export function subscribeToPipeline(listener: PipelineListener) {
  pipelineListeners.add(listener);
  return () => {
    pipelineListeners.delete(listener);
  };
}

export function broadcastPipelineEvent(jobId: string, event: string, payload: any) {
  // Save historical events in a job-specific replay cache if needed,
  // but we can also stream direct. We'll store events in the job record
  // so the replay stream handler can simply loop through past transitions.
  pipelineListeners.forEach(listener => {
    try {
      listener(jobId, event, payload);
    } catch (e) {
      // ignore client disconnect
    }
  });
}

// Replays all events for a given job status
export function getJobStreamEvents(job: Job): Array<{ event: string; data: any }> {
  const events: Array<{ event: string; data: any }> = [];
  
  // Reconstruct event stream history for re-connection
  const addStageEvents = (stageName: string, progress: any) => {
    if (progress.status === 'pending') return;
    events.push({
      event: 'stage_start',
      data: { stage: stageName, timestamp: progress.startedAt }
    });
    if (progress.status === 'completed') {
      events.push({
        event: 'stage_complete',
        data: {
          stage: stageName,
          timestamp: progress.completedAt,
          output: progress.output,
          costUsd: progress.costUsd,
          latencyMs: progress.latencyMs,
          repairLogs: progress.repairLogs
        }
      });
    } else if (progress.status === 'failed') {
      events.push({
        event: 'stage_failed',
        data: {
          stage: stageName,
          timestamp: progress.completedAt,
          error: progress.error,
          repairLogs: progress.repairLogs
        }
      });
    }
  };

  addStageEvents('intent_extraction', job.stages.intent_extraction);
  addStageEvents('schema_generation', job.stages.schema_generation);
  addStageEvents('spec_generation', job.stages.spec_generation);

  if (job.status === 'completed') {
    events.push({
      event: 'generation_complete',
      data: {
        jobId: job.id,
        appSpec: job.finalAppSpec,
        costBreakdown: job.costBreakdown
      }
    });
  } else if (job.status === 'failed') {
    events.push({
      event: 'generation_complete',
      data: {
        jobId: job.id,
        error: job.error
      }
    });
  }

  return events;
}

// Executes a stage with robust fallback routing
async function executeStageWithFallback(
  stage: 'intent_extraction' | 'schema_generation' | 'spec_generation',
  jobId: string,
  messages: any[],
  originalPrompt: string,
  inputData?: any
): Promise<GatewayResponse> {
  const stageConfig = ROUTING_CONFIG[stage] || ROUTING_CONFIG.repair;
  const routes: ModelRoute[] = [
    stageConfig.primary,
    stageConfig.fallback,
    // Universal fallback: OpenRouter auto or GPT-4o-mini
    { provider: 'openrouter', model: 'openrouter/openai/gpt-4o' },
    // Absolute fallback: Mock mode (ensures no crash)
    { provider: 'mock', model: 'mock-model' }
  ];

  let lastError: any = null;

  for (const route of routes) {
    try {
      console.log(`Running stage ${stage} with route ${route.provider}/${route.model}...`);
      const response = await callGateway(route, messages, stage, originalPrompt, inputData);
      return response; // Success!
    } catch (err: any) {
      console.warn(`Route ${route.provider}/${route.model} failed for stage ${stage}: ${err.message}`);
      lastError = err;
      // Continue to next fallback
    }
  }

  throw new Error(`All gateway providers failed for stage "${stage}". Last error: ${lastError?.message}`);
}

// Core pipeline runner function
export async function runGenerationPipeline(jobId: string) {
  const job = getJob(jobId);
  if (!job) return;

  job.status = 'running';
  saveJob(job);

  try {
    // ==========================================
    // STAGE 1: INTENT EXTRACTION
    // ==========================================
    let intentOutput: AppIntent;
    {
      const stageName = 'intent_extraction';
      const progress = job.stages[stageName];
      progress.status = 'running';
      progress.startedAt = new Date().toISOString();
      saveJob(job);
      broadcastPipelineEvent(jobId, 'stage_start', { stage: stageName, timestamp: progress.startedAt });

      const systemPrompt = `You are a system architect. Extract the user's intent into a structured JSON object.
You must output ONLY valid JSON matching the following schema. Do NOT include markdown code block wrappers (like \`\`\`json).

Output Format:
{
  "appName": "Name of the application",
  "appType": "crm" | "project_management" | "ecommerce" | "hr" | "inventory" | "content_platform" | "analytics" | "custom",
  "features": ["Feature 1", "Feature 2"],
  "entities": ["Entity1", "Entity2"],
  "integrationsRequested": ["slack", "whatsapp", "stripe", "gmail", "jira"],
  "assumptions": ["Assumption 1", "Assumption 2"]
}

Rules:
1. "appType" must be one of the enum values listed above. If not a match, use "custom".
2. If the user's prompt is vague (under ~10 words) or ambiguous, do NOT crash: proceed and document reasonable assumptions in the "assumptions" field.
3. Detect integrations requested (e.g. slack, whatsapp, stripe, gmail, jira).`;

      const messages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: job.prompt }
      ] as any[];

      const response = await executeStageWithFallback(stageName, jobId, messages, job.prompt);
      
      // Validation & Repair
      let valResult = validateIntent(safeParseJson(response.text));
      let repairCount = 0;
      let finalObj = safeParseJson(response.text);

      if (!valResult.isValid) {
        // Attempt programmatic repair
        const repair = repairStageOutput(stageName, response.text, valResult.errors);
        progress.repairLogs.push(repair.log);
        valResult = validateIntent(repair.repaired);
        finalObj = repair.repaired;

        if (!valResult.isValid) {
          // Programmatic repair failed. Execute exactly one targeted correction re-prompt retry
          const correctionPrompt = `Your previous JSON output failed validation.
Validation errors:
${valResult.errors.map(e => `- ${e.path}: ${e.message}`).join('\n')}

Previous output:
${JSON.stringify(finalObj, null, 2)}

Please output ONLY the corrected valid JSON matching the schema.`;
          
          const retryMessages = [
            ...messages,
            { role: 'assistant', content: response.text },
            { role: 'user', content: correctionPrompt }
          ];

          const retryResponse = await executeStageWithFallback(stageName, jobId, retryMessages, job.prompt);
          valResult = validateIntent(safeParseJson(retryResponse.text));
          finalObj = safeParseJson(retryResponse.text);

          if (!valResult.isValid) {
            // Reprompt output failed validation, run repair one final time on it
            const retryRepair = repairStageOutput(stageName, retryResponse.text, valResult.errors);
            progress.repairLogs.push({
              ...retryRepair.log,
              outcome: 'failed',
              details: 'Targeted retry failed. Applied final programmatic repair fallback.'
            });
            valResult = validateIntent(retryRepair.repaired);
            finalObj = retryRepair.repaired;
          }
        }
      }

      progress.status = valResult.isValid ? 'completed' : 'failed';
      progress.completedAt = new Date().toISOString();
      progress.latencyMs = response.latencyMs;
      progress.tokensUsed = response.tokens;
      progress.costUsd = response.costUsd;
      progress.output = finalObj;
      
      // Update overall cost
      updateJobCosts(job, stageName, response.model, response.provider, response.costUsd, response.tokens);

      if (!valResult.isValid) {
        throw new Error('Stage 1 (Intent Extraction) failed validation checks after repair/retries.');
      }
      
      intentOutput = finalObj;
      broadcastPipelineEvent(jobId, 'stage_complete', {
        stage: stageName,
        timestamp: progress.completedAt,
        output: finalObj,
        costUsd: response.costUsd,
        latencyMs: response.latencyMs,
        repairLogs: progress.repairLogs
      });
    }

    // ==========================================
    // STAGE 2: SCHEMA GENERATION
    // ==========================================
    let schemaOutput: DataSchema;
    {
      const stageName = 'schema_generation';
      const progress = job.stages[stageName];
      progress.status = 'running';
      progress.startedAt = new Date().toISOString();
      saveJob(job);
      broadcastPipelineEvent(jobId, 'stage_start', { stage: stageName, timestamp: progress.startedAt });

      const systemPrompt = `You are a database engineer. Convert the given AppIntent object into a relational DataSchema.
Output ONLY a valid JSON array of EntitySchema objects. Do NOT include markdown code block wrappers (like \`\`\`json).

Output Format:
[
  {
    "name": "EntityName (CamelCase, e.g. Customer)",
    "tableName": "table_name (snake_case, e.g. customers)",
    "fields": [
      {
        "name": "fieldName",
        "type": "string" | "number" | "boolean" | "datetime" | "text" | "json",
        "nullable": false,
        "isRelation": false,
        "isPrimary": false,
        "isUnique": false
      }
    ],
    "relations": [
      {
        "type": "hasMany" | "belongsTo" | "hasOne",
        "target": "TargetEntityName",
        "foreignKey": "fkFieldName",
        "onDelete": "CASCADE" | "SET_NULL" | "RESTRICT"
      }
    ]
  }
]

Critical Rules:
1. Every entity MUST carry a "tenantId" field of type "string" (nullable: false, isRelation: false, isPrimary: false, isUnique: false).
2. Every entity must have an "id" field (isPrimary: true).
3. Relations MUST be bidirectionally consistent. If Entity A has R1 (type: hasMany, target: B, foreignKey: aId), then Entity B MUST have R2 (type: belongsTo, target: A, foreignKey: aId).
4. If a field is a foreign key, make sure its "isRelation" is set to true.`;

      const messages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify(intentOutput, null, 2) }
      ] as any[];

      const response = await executeStageWithFallback(stageName, jobId, messages, job.prompt, intentOutput);
      
      // Validation & Repair
      let valResult = validateSchema(safeParseJson(response.text));
      let finalObj = safeParseJson(response.text);

      if (!valResult.isValid) {
        const repair = repairStageOutput(stageName, response.text, valResult.errors);
        progress.repairLogs.push(repair.log);
        valResult = validateSchema(repair.repaired);
        finalObj = repair.repaired;

        if (!valResult.isValid) {
          const correctionPrompt = `Your previous JSON schema output failed validation.
Validation errors:
${valResult.errors.map(e => `- ${e.path}: ${e.message}`).join('\n')}

Previous output:
${JSON.stringify(finalObj, null, 2)}

Please output ONLY the corrected valid JSON array of EntitySchemas matching the rules.`;
          
          const retryMessages = [
            ...messages,
            { role: 'assistant', content: response.text },
            { role: 'user', content: correctionPrompt }
          ];

          const retryResponse = await executeStageWithFallback(stageName, jobId, retryMessages, job.prompt, intentOutput);
          valResult = validateSchema(safeParseJson(retryResponse.text));
          finalObj = safeParseJson(retryResponse.text);

          if (!valResult.isValid) {
            const retryRepair = repairStageOutput(stageName, retryResponse.text, valResult.errors);
            progress.repairLogs.push({
              ...retryRepair.log,
              outcome: 'failed',
              details: 'Targeted retry failed. Applied final programmatic repair fallback.'
            });
            valResult = validateSchema(retryRepair.repaired);
            finalObj = retryRepair.repaired;
          }
        }
      }

      progress.status = valResult.isValid ? 'completed' : 'failed';
      progress.completedAt = new Date().toISOString();
      progress.latencyMs = response.latencyMs;
      progress.tokensUsed = response.tokens;
      progress.costUsd = response.costUsd;
      progress.output = finalObj;

      updateJobCosts(job, stageName, response.model, response.provider, response.costUsd, response.tokens);

      if (!valResult.isValid) {
        throw new Error('Stage 2 (Schema Generation) failed validation checks after repair/retries.');
      }

      schemaOutput = finalObj;
      broadcastPipelineEvent(jobId, 'stage_complete', {
        stage: stageName,
        timestamp: progress.completedAt,
        output: finalObj,
        costUsd: response.costUsd,
        latencyMs: response.latencyMs,
        repairLogs: progress.repairLogs
      });
    }

    // ==========================================
    // STAGE 3: APP SPEC GENERATION
    // ==========================================
    let specOutput: AppSpec;
    {
      const stageName = 'spec_generation';
      const progress = job.stages[stageName];
      progress.status = 'running';
      progress.startedAt = new Date().toISOString();
      saveJob(job);
      broadcastPipelineEvent(jobId, 'stage_start', { stage: stageName, timestamp: progress.startedAt });

      const systemPrompt = `You are a solution architect. Convert the DataSchema into a complete validated AppSpec configuration.
Output ONLY a valid JSON object matching the following format. Do NOT include markdown code block wrappers (like \`\`\`json).

Output Format:
{
  "pages": [
    {
      "name": "Page Name",
      "route": "/route-path",
      "layout": "list" | "detail" | "dashboard" | "settings",
      "boundEntity": "EntityName",
      "components": ["table" | "form" | "chart" | "card"]
    }
  ],
  "apiEndpoints": [
    {
      "path": "/api/route-path",
      "method": "GET" | "POST" | "PUT" | "DELETE",
      "handlerDescription": "Describe what this endpoint does",
      "boundEntity": "EntityName",
      "authRequired": "Y" | "N",
      "rateLimitFlag": true | false
    }
  ],
  "authRules": {
    "roles": ["admin", "user"],
    "permissions": {
      "admin": {
        "EntityName": { "read": true, "write": true, "delete": true }
      },
      "user": {
        "EntityName": { "read": true, "write": false, "delete": false }
      }
    }
  },
  "integrationHooks": [
    {
      "integrationId": "slack" | "whatsapp" | "stripe" | "gmail" | "jira",
      "trigger": "record_created" | "record_updated" | "status_changed" | "payment_event" | "record_event" | "task_event",
      "action": "send_channel_message" | "send_template_message" | "charge_card" | "send_email" | "create_issue"
    }
  ],
  "workflowStubs": [
    {
      "name": "Trigger Slack Alert on Task Overdue",
      "trigger": {
        "entity": "EntityName",
        "event": "created" | "updated" | "deleted" | "status_changed",
        "condition": "status === 'overdue' (optional filter expression)"
      },
      "integration": "slack" | "whatsapp" | "stripe" | "gmail" | "jira",
      "action": "action_id",
      "payload": {
        "inputFieldName": "{{Entity.fieldName}} (mapped variables)"
      }
    }
  ]
}

Critical Rules:
1. Every page MUST have at least one corresponding API endpoint. A page with no API is a validation failure.
2. Every workflowStub must reference a valid entity from the DataSchema.
3. Every hook and workflowStub must reference integrationIds (slack, whatsapp, stripe, gmail, jira) and actionIds that exist in the registry.
4. Auth rules must only reference roles defined in the "roles" block, and entities in the DataSchema.
5. Create at least one workflowStub per requested integration from Stage 1: ${intentOutput.integrationsRequested.join(', ')}.`;

      const messages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify(schemaOutput, null, 2) }
      ] as any[];

      const response = await executeStageWithFallback(stageName, jobId, messages, job.prompt, schemaOutput);
      
      // Validation & Repair
      let valResult = validateAppSpec(safeParseJson(response.text), schemaOutput);
      let finalObj = safeParseJson(response.text);

      if (!valResult.isValid) {
        const repair = repairStageOutput(stageName, response.text, valResult.errors, schemaOutput);
        progress.repairLogs.push(repair.log);
        valResult = validateAppSpec(repair.repaired, schemaOutput);
        finalObj = repair.repaired;

        if (!valResult.isValid) {
          const correctionPrompt = `Your previous JSON AppSpec output failed validation.
Validation errors:
${valResult.errors.map(e => `- ${e.path}: ${e.message}`).join('\n')}

Previous output:
${JSON.stringify(finalObj, null, 2)}

Please output ONLY the corrected valid JSON AppSpec object matching the rules.`;
          
          const retryMessages = [
            ...messages,
            { role: 'assistant', content: response.text },
            { role: 'user', content: correctionPrompt }
          ];

          const retryResponse = await executeStageWithFallback(stageName, jobId, retryMessages, job.prompt, schemaOutput);
          valResult = validateAppSpec(safeParseJson(retryResponse.text), schemaOutput);
          finalObj = safeParseJson(retryResponse.text);

          if (!valResult.isValid) {
            const retryRepair = repairStageOutput(stageName, retryResponse.text, valResult.errors, schemaOutput);
            progress.repairLogs.push({
              ...retryRepair.log,
              outcome: 'failed',
              details: 'Targeted retry failed. Applied final programmatic repair fallback.'
            });
            valResult = validateAppSpec(retryRepair.repaired, schemaOutput);
            finalObj = retryRepair.repaired;
          }
        }
      }

      progress.status = valResult.isValid ? 'completed' : 'failed';
      progress.completedAt = new Date().toISOString();
      progress.latencyMs = response.latencyMs;
      progress.tokensUsed = response.tokens;
      progress.costUsd = response.costUsd;
      progress.output = finalObj;

      updateJobCosts(job, stageName, response.model, response.provider, response.costUsd, response.tokens);

      if (!valResult.isValid) {
        throw new Error('Stage 3 (App Spec Generation) failed validation checks after repair/retries.');
      }

      specOutput = finalObj;
      broadcastPipelineEvent(jobId, 'stage_complete', {
        stage: stageName,
        timestamp: progress.completedAt,
        output: finalObj,
        costUsd: response.costUsd,
        latencyMs: response.latencyMs,
        repairLogs: progress.repairLogs
      });
    }

    // Done!
    job.status = 'completed';
    job.finalAppSpec = specOutput;
    saveJob(job);

    broadcastPipelineEvent(jobId, 'generation_complete', {
      jobId,
      appSpec: specOutput,
      costBreakdown: job.costBreakdown
    });

  } catch (error: any) {
    console.error(`Pipeline runner failed for Job ${jobId}:`, error);
    job.status = 'failed';
    job.error = error.message || 'Pipeline failed at an active stage.';
    saveJob(job);

    broadcastPipelineEvent(jobId, 'generation_complete', {
      jobId,
      error: job.error
    });
  }
}

// Helper to safely parse JSON or return empty object/array
function safeParseJson(text: string): any {
  try {
    // Strips markdown wrappers just in case
    let cleaned = text.trim();
    if (cleaned.includes('```')) {
      const match = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (match && match[1]) {
        cleaned = match[1].trim();
      }
    }
    return JSON.parse(cleaned);
  } catch (e) {
    // Fallback based on content structure
    if (text.trim().startsWith('[')) return [];
    return {};
  }
}

function updateJobCosts(
  job: Job,
  stage: string,
  model: string,
  provider: string,
  costUsd: number,
  tokens: { input: number; output: number }
) {
  // Accumulate totals
  job.costBreakdown.totalTokens.input += tokens.input;
  job.costBreakdown.totalTokens.output += tokens.output;
  job.costBreakdown.totalCostUsd += costUsd;

  // Track per-stage
  job.costBreakdown.stages[stage] = {
    model,
    provider,
    costUsd,
    tokens
  };
  saveJob(job);
}

// Expose direct manual repair endpoint support
export function runManualRepair(jobId: string, stageName: 'intent_extraction' | 'schema_generation' | 'spec_generation', errorHint: string): any {
  const job = getJob(jobId);
  if (!job) throw new Error('Job not found');

  const progress = job.stages[stageName];
  if (!progress.output) throw new Error(`No output found in stage ${stageName} to repair`);

  const mockError: ValidationError = {
    path: 'manual_trigger',
    message: errorHint || 'Manual repair triggered',
    type: 'consistency'
  };

  const contextData = stageName === 'spec_generation' ? job.stages.schema_generation.output : undefined;
  const rawString = JSON.stringify(progress.output);
  
  const repair = repairStageOutput(stageName, rawString, [mockError], contextData);
  
  // Update stage output
  progress.output = repair.repaired;
  progress.repairLogs.push(repair.log);
  
  if (stageName === 'spec_generation') {
    job.finalAppSpec = repair.repaired;
  }

  saveJob(job);
  return repair.repaired;
}
