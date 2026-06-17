import { ZodError } from 'zod';
import { AppIntentSchema, DataSchemaSpec, AppSpecSchema, DataSchema, AppIntent, AppSpec } from '../types/schemas';
import { INTEGRATION_REGISTRY } from '../integrations/registry';

export interface ValidationError {
  path: string;
  message: string;
  type: 'structural' | 'semantic' | 'consistency';
}

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
}

export function validateIntent(intentObj: any): ValidationResult {
  const errors: ValidationError[] = [];
  
  // 1. Structural Validation
  try {
    AppIntentSchema.parse(intentObj);
  } catch (error: any) {
    const isZodError = error && (error instanceof ZodError || error.name === 'ZodError' || Array.isArray(error.errors) || Array.isArray(error.issues));
    if (isZodError) {
      const issues = error.errors || error.issues || [];
      issues.forEach((e: any) => {
        errors.push({
          path: e.path.join('.'),
          message: `${e.message} (expected ${e.code})`,
          type: 'structural'
        });
      });
    } else {
      errors.push({ path: '', message: error.message || 'Unknown JSON structure error', type: 'structural' });
    }
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

export function validateSchema(schemaObj: any): ValidationResult {
  const errors: ValidationError[] = [];
  let parsedSchema: DataSchema = [];

  // 1. Structural Validation
  try {
    parsedSchema = DataSchemaSpec.parse(schemaObj);
  } catch (error: any) {
    const isZodError = error && (error instanceof ZodError || error.name === 'ZodError' || Array.isArray(error.errors) || Array.isArray(error.issues));
    if (isZodError) {
      const issues = error.errors || error.issues || [];
      issues.forEach((e: any) => {
        errors.push({
          path: `schema.${e.path.join('.')}`,
          message: e.message,
          type: 'structural'
        });
      });
    } else {
      errors.push({ path: 'schema', message: error.message || 'Malformed schema object', type: 'structural' });
    }
    return { isValid: false, errors };
  }

  // 2. Custom Rule: tenantId must be on EVERY entity
  parsedSchema.forEach(entity => {
    const hasTenantId = entity.fields.some(
      f => f.name.toLowerCase() === 'tenantid'
    );
    if (!hasTenantId) {
      errors.push({
        path: `schema.${entity.name}`,
        message: `Entity "${entity.name}" is missing the required "tenantId" field.`,
        type: 'semantic'
      });
    }
  });

  // 3. Custom Rule: Relation bidirectional consistency
  const entityNames = new Set(parsedSchema.map(e => e.name));

  parsedSchema.forEach(entity => {
    entity.relations.forEach(rel => {
      // Ensure target entity exists
      if (!entityNames.has(rel.target)) {
        errors.push({
          path: `schema.${entity.name}.relations`,
          message: `Relation target "${rel.target}" on Entity "${entity.name}" does not exist in schema.`,
          type: 'consistency'
        });
        return;
      }

      // Check for corresponding inverse relation
      const targetEntity = parsedSchema.find(e => e.name === rel.target);
      if (targetEntity) {
        let hasInverse = false;

        if (rel.type === 'belongsTo') {
          // B has belongsTo A via fk -> A must have hasMany or hasOne to B via fk
          hasInverse = targetEntity.relations.some(
            inv => (inv.type === 'hasMany' || inv.type === 'hasOne') && inv.target === entity.name && inv.foreignKey === rel.foreignKey
          );
        } else if (rel.type === 'hasMany' || rel.type === 'hasOne') {
          // A has hasMany/hasOne to B via fk -> B must have belongsTo to A via fk
          hasInverse = targetEntity.relations.some(
            inv => inv.type === 'belongsTo' && inv.target === entity.name && inv.foreignKey === rel.foreignKey
          );
        }

        if (!hasInverse) {
          errors.push({
            path: `schema.${entity.name}.relations`,
            message: `Relation consistency failure: Entity "${entity.name}" relates to "${rel.target}" (type: ${rel.type}, foreignKey: ${rel.foreignKey}) but no inverse relation is declared in "${rel.target}".`,
            type: 'consistency'
          });
        }
      }
    });
  });

  return {
    isValid: errors.length === 0,
    errors
  };
}

export function validateAppSpec(specObj: any, dataSchema: DataSchema): ValidationResult {
  const errors: ValidationError[] = [];
  let parsedSpec: AppSpec;

  // 1. Structural Validation
  try {
    parsedSpec = AppSpecSchema.parse(specObj);
  } catch (error: any) {
    const isZodError = error && (error instanceof ZodError || error.name === 'ZodError' || Array.isArray(error.errors) || Array.isArray(error.issues));
    if (isZodError) {
      const issues = error.errors || error.issues || [];
      issues.forEach((e: any) => {
        errors.push({
          path: `spec.${e.path.join('.')}`,
          message: e.message,
          type: 'structural'
        });
      });
    } else {
      errors.push({ path: 'spec', message: error.message || 'Malformed AppSpec object', type: 'structural' });
    }
    return { isValid: false, errors };
  }

  const schemaEntityNames = new Set(dataSchema.map(e => e.name));

  // 2. Custom Rule: Every page must have at least one corresponding API endpoint
  parsedSpec.pages.forEach(page => {
    const hasApi = parsedSpec.apiEndpoints.some(
      api => api.boundEntity === page.boundEntity || 
             api.path.replace('/api/', '/') === page.route ||
             page.route.startsWith(api.path.replace('/api/', '/'))
    );
    if (!hasApi) {
      errors.push({
        path: `spec.pages.${page.name}`,
        message: `Page "${page.name}" binds to entity "${page.boundEntity}" and route "${page.route}" but has no corresponding API endpoints.`,
        type: 'consistency'
      });
    }

    // Check if bound entity exists in DataSchema
    if (!schemaEntityNames.has(page.boundEntity)) {
      errors.push({
        path: `spec.pages.${page.name}`,
        message: `Page "${page.name}" binds to entity "${page.boundEntity}" which does not exist in DataSchema.`,
        type: 'consistency'
      });
    }
  });

  // 3. Custom Rule: API endpoints boundEntity must exist
  parsedSpec.apiEndpoints.forEach(api => {
    if (!schemaEntityNames.has(api.boundEntity)) {
      errors.push({
        path: `spec.apiEndpoints.${api.path}`,
        message: `API endpoint "${api.method} ${api.path}" binds to entity "${api.boundEntity}" which does not exist in DataSchema.`,
        type: 'consistency'
      });
    }
  });

  // 4. Custom Rule: Every workflowStub must reference a valid entity from DataSchema
  parsedSpec.workflowStubs.forEach(wf => {
    if (!schemaEntityNames.has(wf.trigger.entity)) {
      errors.push({
        path: `spec.workflowStubs.${wf.name}`,
        message: `Workflow "${wf.name}" triggers on entity "${wf.trigger.entity}" which does not exist in DataSchema.`,
        type: 'consistency'
      });
    }
  });

  // 5. Custom Rule: Auth rules reference only roles that exist in the authRules block, and entities that exist in DataSchema
  const definedRoles = new Set(parsedSpec.authRules.roles);
  
  Object.keys(parsedSpec.authRules.permissions).forEach(role => {
    if (!definedRoles.has(role)) {
      errors.push({
        path: `spec.authRules.permissions`,
        message: `Auth permissions contains role "${role}" which is not defined in the roles block.`,
        type: 'consistency'
      });
    }

    Object.keys(parsedSpec.authRules.permissions[role]).forEach(entity => {
      if (!schemaEntityNames.has(entity)) {
        errors.push({
          path: `spec.authRules.permissions.${role}`,
          message: `Auth permissions for role "${role}" references entity "${entity}" which does not exist in DataSchema.`,
          type: 'consistency'
        });
      }
    });
  });

  // 6. Custom Rule: Integration hooks reference only registered integrations and valid actions
  parsedSpec.integrationHooks.forEach(hook => {
    const reg = INTEGRATION_REGISTRY[hook.integrationId.toLowerCase()];
    if (!reg) {
      errors.push({
        path: `spec.integrationHooks`,
        message: `Hook references unregistered integration "${hook.integrationId}".`,
        type: 'consistency'
      });
      return;
    }

    const hasAction = reg.actions.some(a => a.id === hook.action);
    if (!hasAction && reg.isImplemented) {
      errors.push({
        path: `spec.integrationHooks.${hook.integrationId}`,
        message: `Hook references action "${hook.action}" which is not supported by integration "${hook.integrationId}".`,
        type: 'consistency'
      });
    }
  });

  // 7. Custom Rule: Workflow stubs reference only registered integrations and valid actions
  parsedSpec.workflowStubs.forEach(wf => {
    const reg = INTEGRATION_REGISTRY[wf.integration.toLowerCase()];
    if (!reg) {
      errors.push({
        path: `spec.workflowStubs.${wf.name}`,
        message: `Workflow references unregistered integration "${wf.integration}".`,
        type: 'consistency'
      });
      return;
    }

    const hasAction = reg.actions.some(a => a.id === wf.action);
    if (!hasAction && reg.isImplemented) {
      errors.push({
        path: `spec.workflowStubs.${wf.name}`,
        message: `Workflow references action "${wf.action}" which is not supported by integration "${wf.integration}".`,
        type: 'consistency'
      });
    }
  });

  return {
    isValid: errors.length === 0,
    errors
  };
}
