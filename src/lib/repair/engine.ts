import { ValidationError } from '../validation/engine';
import { RepairLogEntry, DataSchema, AppSpec } from '../types/schemas';
import { INTEGRATION_REGISTRY } from '../integrations/registry';

// Try to clean and repair raw JSON strings (Structural Repair)
export function repairJsonString(raw: string): { parsed: any; success: boolean; method: string } {
  let cleaned = raw.trim();
  
  // 1. Strip markdown code block wrappers
  if (cleaned.includes('```')) {
    const jsonMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch && jsonMatch[1]) {
      cleaned = jsonMatch[1].trim();
    }
  }

  // 2. Try simple JSON parse
  try {
    const parsed = JSON.parse(cleaned);
    return { parsed, success: true, method: 'strip_markdown' };
  } catch (e) {
    // Attempt basic brace/bracket closures or character fixes
  }

  // 3. Close unclosed brackets/braces (very basic parser)
  try {
    let braceCount = 0;
    let bracketCount = 0;
    let inString = false;
    let escape = false;
    let finalString = '';

    for (let i = 0; i < cleaned.length; i++) {
      const char = cleaned[i];
      finalString += char;

      if (escape) {
        escape = false;
        continue;
      }
      if (char === '\\') {
        escape = true;
        continue;
      }
      if (char === '"') {
        inString = !inString;
        continue;
      }
      if (!inString) {
        if (char === '{') braceCount++;
        else if (char === '}') braceCount--;
        else if (char === '[') bracketCount++;
        else if (char === ']') bracketCount--;
      }
    }

    // Append missing closers
    if (braceCount > 0) {
      finalString += '}'.repeat(braceCount);
    }
    if (bracketCount > 0) {
      finalString += ']'.repeat(bracketCount);
    }

    const parsed = JSON.parse(finalString);
    return { parsed, success: true, method: 'auto_close_brackets' };
  } catch (err) {
    // return fail
  }

  return { parsed: null, success: false, method: 'none' };
}

export function repairStageOutput(
  stage: 'intent_extraction' | 'schema_generation' | 'spec_generation',
  rawOutput: string,
  errors: ValidationError[],
  contextData?: any // e.g. DataSchema for stage 3
): { repaired: any; log: RepairLogEntry } {
  const timestamp = new Date().toISOString();
  
  // --- 1. STRUCTURAL REPAIR: Check JSON parsing first ---
  const jsonFix = repairJsonString(rawOutput);
  let obj = jsonFix.parsed;

  if (!jsonFix.success || !obj) {
    // Parse failed entirely, fill total defaults
    let defaultObj: any = {};
    if (stage === 'intent_extraction') {
      defaultObj = {
        appName: 'Recovered App',
        appType: 'custom',
        features: ['Dashboard'],
        entities: ['User'],
        integrationsRequested: [],
        assumptions: ['Default fallback template loaded']
      };
    } else if (stage === 'schema_generation') {
      defaultObj = [
        {
          name: 'User',
          tableName: 'users',
          fields: [
            { name: 'id', type: 'string', nullable: false, isRelation: false, isPrimary: true, isUnique: true },
            { name: 'tenantId', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false },
            { name: 'name', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false }
          ],
          relations: []
        }
      ];
    } else {
      defaultObj = {
        pages: [],
        apiEndpoints: [],
        authRules: { roles: ['admin'], permissions: {} },
        integrationHooks: [],
        workflowStubs: []
      };
    }

    return {
      repaired: defaultObj,
      log: {
        stage,
        strategy: 'structural_default_padding',
        errorInput: rawOutput.substring(0, 100) + '...',
        outcome: 'repaired',
        details: 'Failed JSON parsing entirely. Populated full typed fallback schema.',
        timestamp
      }
    };
  }

  // --- 2. FIELD REPAIR & CONSISTENCY REPAIR BY STAGE ---
  let strategyApplied = 'none';
  let repairDetails = '';

  if (stage === 'intent_extraction') {
    // Fill in default values for missing root keys
    const defaults: any = {
      appName: 'Default App',
      appType: 'custom',
      features: [],
      entities: [],
      integrationsRequested: [],
      assumptions: []
    };

    let modified = false;
    for (const key of Object.keys(defaults)) {
      if (obj[key] === undefined || obj[key] === null) {
        obj[key] = defaults[key];
        modified = true;
      }
    }

    if (modified) {
      strategyApplied = 'field_default_padding';
      repairDetails = 'Filled missing root properties in AppIntent.';
    }

  } else if (stage === 'schema_generation') {
    if (!Array.isArray(obj)) {
      obj = [obj]; // Ensure list
      strategyApplied = 'structural_array_wrap';
      repairDetails = 'Wrapped single entity schema in an array.';
    }

    let tenantIdAdded = false;
    let relationsRepaired = false;
    let tablesNormalized = false;

    obj.forEach((entity: any) => {
      // Field Repair: Ensure tableName is snake_case
      if (entity.name && (!entity.tableName || entity.tableName.includes(' ') || entity.tableName.toLowerCase() !== entity.tableName)) {
        entity.tableName = entity.name.toLowerCase().replace(/[^a-z0-9_]/g, '_') + 's';
        tablesNormalized = true;
      }

      // Field Repair: Ensure tenantId exists
      const hasTenantId = entity.fields?.some((f: any) => f.name.toLowerCase() === 'tenantid');
      if (!hasTenantId && Array.isArray(entity.fields)) {
        entity.fields.push({
          name: 'tenantId',
          type: 'string',
          nullable: false,
          isRelation: false,
          isPrimary: false,
          isUnique: false
        });
        tenantIdAdded = true;
      }

      // Ensure primary key id exists
      const hasId = entity.fields?.some((f: any) => f.name === 'id');
      if (!hasId && Array.isArray(entity.fields)) {
        entity.fields.unshift({
          name: 'id',
          type: 'string',
          nullable: false,
          isRelation: false,
          isPrimary: true,
          isUnique: true
        });
      }

      // Default empty arrays
      if (!entity.fields) entity.fields = [];
      if (!entity.relations) entity.relations = [];
    });

    // Consistency Repair: Enforce bidirectional relations and filter invalid ones
    const entityNames = new Set(obj.map((e: any) => e.name));
    let relationsFiltered = false;

    obj.forEach((entity: any) => {
      if (Array.isArray(entity.relations)) {
        const initialCount = entity.relations.length;
        entity.relations = entity.relations.filter((rel: any) => {
          return rel && rel.target && entityNames.has(rel.target);
        });
        if (entity.relations.length < initialCount) {
          relationsFiltered = true;
        }

        entity.relations.forEach((rel: any) => {
          const targetEntity = obj.find((e: any) => e.name === rel.target);
          if (targetEntity) {
            const isBelongsTo = rel.type === 'belongsTo';
            const inverseType = isBelongsTo ? 'hasMany' : 'belongsTo';

            const hasInverse = targetEntity.relations.some(
              (inv: any) => inv.target === entity.name && inv.foreignKey === rel.foreignKey
            );

            if (!hasInverse) {
              targetEntity.relations.push({
                type: inverseType,
                target: entity.name,
                foreignKey: rel.foreignKey,
                onDelete: isBelongsTo ? 'CASCADE' : 'RESTRICT'
              });
              relationsRepaired = true;
            }
          }
        });
      }
    });

    const strategies: string[] = [];
    if (tenantIdAdded) strategies.push('field_tenant_id_injection');
    if (relationsRepaired) strategies.push('consistency_bidirectional_mapping');
    if (relationsFiltered) strategies.push('consistency_broken_relation_filtering');
    if (tablesNormalized) strategies.push('field_table_name_normalization');

    if (strategies.length > 0) {
      strategyApplied = strategies.join('+');
      repairDetails = `Repaired schema settings: tenantIds injected (${tenantIdAdded}), tables normalized (${tablesNormalized}), relations bound (${relationsRepaired}), invalid relations filtered (${relationsFiltered}).`;
    }

  } else if (stage === 'spec_generation') {
    const dataSchema = (contextData || []) as DataSchema;
    const schemaEntityNames = new Set(dataSchema.map(e => e.name));

    // Structural default blocks
    if (!obj.pages) obj.pages = [];
    if (!obj.apiEndpoints) obj.apiEndpoints = [];
    if (!obj.authRules) obj.authRules = { roles: ['admin', 'user'], permissions: {} };
    if (!obj.integrationHooks) obj.integrationHooks = [];
    if (!obj.workflowStubs) obj.workflowStubs = [];

    let apiAdded = false;
    let entityReferencesFixed = false;
    let authRolesPadded = false;
    let integrationReferencesFixed = false;

    // Consistency Repair 1: Every page must have at least one API endpoint
    obj.pages.forEach((page: any) => {
      // Validate boundEntity existence, fix if not
      if (!schemaEntityNames.has(page.boundEntity) && dataSchema.length > 0) {
        page.boundEntity = dataSchema[0].name;
        entityReferencesFixed = true;
      }

      const hasApi = obj.apiEndpoints.some(
        (api: any) => api.boundEntity === page.boundEntity || 
               api.path.replace('/api/', '/') === page.route
      );

      if (!hasApi) {
        // Create matching CRUD API endpoints
        const endpointPath = `/api/${page.boundEntity.toLowerCase()}s`;
        obj.apiEndpoints.push({
          path: endpointPath,
          method: 'GET',
          handlerDescription: `List all ${page.boundEntity}s for ${page.name}`,
          boundEntity: page.boundEntity,
          authRequired: 'Y',
          rateLimitFlag: false
        });
        apiAdded = true;
      }
    });

    // Consistency Repair 2: Verify API endpoint boundEntity exists
    obj.apiEndpoints.forEach((api: any) => {
      if (!schemaEntityNames.has(api.boundEntity) && dataSchema.length > 0) {
        api.boundEntity = dataSchema[0].name;
        entityReferencesFixed = true;
      }
    });

    // Consistency Repair 3: Verify workflowStub trigger entities exist
    obj.workflowStubs.forEach((wf: any) => {
      if (!schemaEntityNames.has(wf.trigger?.entity) && dataSchema.length > 0) {
        wf.trigger = {
          ...wf.trigger,
          entity: dataSchema[0].name
        };
        entityReferencesFixed = true;
      }

      // Check integration and action
      const reg = INTEGRATION_REGISTRY[wf.integration?.toLowerCase()];
      if (!reg) {
        wf.integration = 'slack'; // fallback
        wf.action = 'send_channel_message';
        integrationReferencesFixed = true;
      } else {
        const hasAction = reg.actions.some(a => a.id === wf.action);
        if (!hasAction && reg.actions.length > 0) {
          wf.action = reg.actions[0].id;
          integrationReferencesFixed = true;
        }
      }
    });

    // Consistency Repair 4: Auth rules Roles consistency
    if (!Array.isArray(obj.authRules.roles) || obj.authRules.roles.length === 0) {
      obj.authRules.roles = ['admin', 'user'];
      authRolesPadded = true;
    }
    if (!obj.authRules.permissions) {
      obj.authRules.permissions = {};
      authRolesPadded = true;
    }

    const definedRoles = new Set(obj.authRules.roles);
    obj.authRules.roles.forEach((role: string) => {
      if (!obj.authRules.permissions[role]) {
        obj.authRules.permissions[role] = {};
        authRolesPadded = true;
      }
      dataSchema.forEach(entity => {
        if (!obj.authRules.permissions[role][entity.name]) {
          obj.authRules.permissions[role][entity.name] = {
            read: true,
            write: role === 'admin',
            delete: role === 'admin'
          };
          authRolesPadded = true;
        }
      });
    });

    // Clean up permissions mapping to non-existent entities
    Object.keys(obj.authRules.permissions).forEach(role => {
      if (!definedRoles.has(role)) {
        delete obj.authRules.permissions[role];
        authRolesPadded = true;
      } else {
        Object.keys(obj.authRules.permissions[role]).forEach(ent => {
          if (!schemaEntityNames.has(ent)) {
            delete obj.authRules.permissions[role][ent];
            entityReferencesFixed = true;
          }
        });
      }
    });

    const strategies: string[] = [];
    if (apiAdded) strategies.push('consistency_api_endpoint_generation');
    if (entityReferencesFixed) strategies.push('consistency_entity_reference_mapping');
    if (authRolesPadded) strategies.push('field_auth_matrix_padding');
    if (integrationReferencesFixed) strategies.push('consistency_integration_stub_mapping');

    if (strategies.length > 0) {
      strategyApplied = strategies.join('+');
      repairDetails = `Repaired AppSpec consistency: APIs created (${apiAdded}), references fixed (${entityReferencesFixed}), auth matrix sync (${authRolesPadded}), integrations mapped (${integrationReferencesFixed}).`;
    }
  }

  return {
    repaired: obj,
    log: {
      stage,
      strategy: strategyApplied !== 'none' ? strategyApplied : 'structural_json_rebuild',
      errorInput: JSON.stringify(errors),
      outcome: 'repaired',
      details: repairDetails || 'Repaired JSON structure and closed unclosed nodes.',
      timestamp
    }
  };
}
