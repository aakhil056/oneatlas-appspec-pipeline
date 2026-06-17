import { z } from 'zod';

// --- STAGE 1: APP INTENT ---
export const AppTypeEnum = z.enum([
  'crm',
  'project_management',
  'ecommerce',
  'hr',
  'inventory',
  'content_platform',
  'analytics',
  'custom'
]);

export const AppIntentSchema = z.object({
  appName: z.string(),
  appType: AppTypeEnum,
  features: z.array(z.string()),
  entities: z.array(z.string()),
  integrationsRequested: z.array(z.string()),
  assumptions: z.array(z.string()),
  clarificationRequired: z.boolean().optional(),
  clarificationQuestion: z.string().optional()
});

export type AppIntent = z.infer<typeof AppIntentSchema>;

// --- STAGE 2: DATA SCHEMA ---
export const FieldSchema = z.object({
  name: z.string(),
  type: z.string(), // 'string' | 'number' | 'boolean' | 'datetime' | 'text' | 'json'
  nullable: z.boolean(),
  isRelation: z.boolean(),
  isPrimary: z.boolean(),
  isUnique: z.boolean()
});

export type Field = z.infer<typeof FieldSchema>;

export const RelationTypeEnum = z.enum(['hasMany', 'belongsTo', 'hasOne']);
export const OnDeleteEnum = z.enum(['CASCADE', 'SET_NULL', 'RESTRICT']);

export const RelationSchema = z.object({
  type: RelationTypeEnum,
  target: z.string(), // Target Entity Name
  foreignKey: z.string(),
  onDelete: OnDeleteEnum
});

export type Relation = z.infer<typeof RelationSchema>;

export const EntitySchema = z.object({
  name: z.string(), // Entity Name (e.g. Lead)
  tableName: z.string(), // snake_case (e.g. leads)
  fields: z.array(FieldSchema),
  relations: z.array(RelationSchema)
});

export type Entity = z.infer<typeof EntitySchema>;

export const DataSchemaSpec = z.array(EntitySchema);
export type DataSchema = z.infer<typeof DataSchemaSpec>;

// --- STAGE 3: APP SPEC ---
export const LayoutEnum = z.enum(['list', 'detail', 'dashboard', 'settings']);
export const ComponentEnum = z.enum(['table', 'form', 'chart', 'card']);

export const PageSpecSchema = z.object({
  name: z.string(),
  route: z.string(),
  layout: LayoutEnum,
  boundEntity: z.string(),
  components: z.array(ComponentEnum)
});

export type PageSpec = z.infer<typeof PageSpecSchema>;

export const HttpMethodEnum = z.enum(['GET', 'POST', 'PUT', 'DELETE']);

export const ApiEndpointSchema = z.object({
  path: z.string(),
  method: HttpMethodEnum,
  handlerDescription: z.string(),
  boundEntity: z.string(),
  authRequired: z.enum(['Y', 'N']),
  rateLimitFlag: z.boolean()
});

export type ApiEndpoint = z.infer<typeof ApiEndpointSchema>;

export const PermissionMatrixSchema = z.object({
  read: z.boolean(),
  write: z.boolean(),
  delete: z.boolean()
});

export type PermissionMatrix = z.infer<typeof PermissionMatrixSchema>;

// Role name -> Entity name -> Permissions
export const AuthRulesSchema = z.object({
  roles: z.array(z.string()),
  permissions: z.record(z.string(), z.record(z.string(), PermissionMatrixSchema))
});

export type AuthRules = z.infer<typeof AuthRulesSchema>;

export const IntegrationHookSchema = z.object({
  integrationId: z.string(),
  trigger: z.string(),
  action: z.string()
});

export type IntegrationHook = z.infer<typeof IntegrationHookSchema>;

export const WorkflowStubSchema = z.object({
  name: z.string(),
  trigger: z.object({
    entity: z.string(),
    event: z.enum(['created', 'updated', 'deleted', 'status_changed']),
    condition: z.string().optional()
  }),
  integration: z.string(),
  action: z.string(),
  payload: z.record(z.string(), z.union([z.string(), z.record(z.string(), z.string())])) // mappings
});

export type WorkflowStub = z.infer<typeof WorkflowStubSchema>;

export const AppSpecSchema = z.object({
  pages: z.array(PageSpecSchema),
  apiEndpoints: z.array(ApiEndpointSchema),
  authRules: AuthRulesSchema,
  integrationHooks: z.array(IntegrationHookSchema),
  workflowStubs: z.array(WorkflowStubSchema)
});

export type AppSpec = z.infer<typeof AppSpecSchema>;

// --- ENTIRE JOB STATE ---
export type StageStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface RepairLogEntry {
  stage: 'intent_extraction' | 'schema_generation' | 'spec_generation';
  strategy: string;
  errorInput: string;
  outcome: 'repaired' | 'escalated' | 'failed';
  details?: string;
  timestamp: string;
}

export interface StageProgress {
  status: StageStatus;
  startedAt?: string;
  completedAt?: string;
  latencyMs?: number;
  tokensUsed?: {
    input: number;
    output: number;
  };
  costUsd?: number;
  output?: any;
  error?: string;
  repairLogs: RepairLogEntry[];
}

export interface Job {
  id: string;
  prompt: string;
  status: StageStatus;
  createdAt: string;
  updatedAt: string;
  stages: {
    intent_extraction: StageProgress;
    schema_generation: StageProgress;
    spec_generation: StageProgress;
  };
  finalAppSpec?: AppSpec;
  error?: string;
  costBreakdown: {
    totalTokens: { input: number; output: number };
    totalCostUsd: number;
    stages: Record<string, { model: string; provider: string; costUsd: number; tokens: { input: number; output: number } }>;
  };
}
