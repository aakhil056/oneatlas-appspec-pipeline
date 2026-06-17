import { COST_TABLE, ModelRoute } from '../config/routing';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface GatewayResponse {
  text: string;
  provider: string;
  model: string;
  tokens: {
    input: number;
    output: number;
  };
  costUsd: number;
  latencyMs: number;
}

// Simple token estimation helper
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// Rule-based mock generator for OneAtlas prompts
export function generateMockResponse(stage: string, prompt: string, inputData?: any): string {
  const lowercasePrompt = prompt.toLowerCase();
  
  if (stage === 'intent_extraction') {
    let appName = 'OneAtlas App';
    let appType = 'custom';
    let features: string[] = [];
    let entities: string[] = [];
    let integrations: string[] = [];
    let assumptions: string[] = [];

    // Parse prompt to fill details
    if (lowercasePrompt.includes('crm') || lowercasePrompt.includes('customer relationship')) {
      appName = 'Real Estate CRM';
      appType = 'crm';
      entities = ['Lead', 'Property', 'Deal', 'Agent'];
      features = ['Lead tracking', 'Property matching', 'Deal closure pipelines', 'Sales analytics'];
      assumptions = ['Agents belong to a tenant agency', 'Deals must link to a property and a lead'];
    } else if (lowercasePrompt.includes('task') || lowercasePrompt.includes('project tracker') || lowercasePrompt.includes('project manager')) {
      appName = lowercasePrompt.includes('engineering') ? 'Engineering Task Manager' : 'Project Tracker';
      appType = 'project_management';
      entities = ['Project', 'Milestone', 'Task', 'User'];
      features = ['Task assignments', 'Due date tracking', 'Project progress metrics', 'Milestone planning'];
      assumptions = ['Tasks must have a project', 'Users have roles (Admin, Lead, Developer)'];
    } else if (lowercasePrompt.includes('inventory') || lowercasePrompt.includes('warehouse')) {
      appName = 'Warehouse Inventory System';
      appType = 'inventory';
      entities = ['Product', 'StockMovement', 'Supplier', 'Warehouse'];
      features = ['Inventory logs', 'Low stock warning alerts', 'Supplier orders', 'Multi-warehouse stock sync'];
      assumptions = ['Each movement is logged', 'Tenant ID segments warehouses'];
    } else if (lowercasePrompt.includes('hr') || lowercasePrompt.includes('employee')) {
      appName = 'HR Hub';
      appType = 'hr';
      entities = ['Employee', 'LeaveRequest', 'PerformanceReview'];
      features = ['Leave request processing', 'Performance tracking', 'Employee directory', 'Manager approvals'];
      assumptions = ['Employees report to a manager', 'Only managers approve leave requests'];
    } else if (lowercasePrompt.includes('ecommerce') || lowercasePrompt.includes('e-commerce') || lowercasePrompt.includes('shop')) {
      appName = 'E-commerce Engine';
      appType = 'ecommerce';
      entities = ['Product', 'Order', 'Customer', 'Payment'];
      features = ['Product catalog', 'Shopping cart & order checkout', 'Stripe checkout billing', 'Order confirmations'];
      assumptions = ['Customers can purchase without registering', 'Payments must be verified via Stripe webhook'];
    } else if (lowercasePrompt.includes('event')) {
      appName = 'EventPass';
      appType = 'analytics';
      entities = ['Event', 'Organizer', 'Attendee', 'Registration'];
      features = ['Event creation panel', 'Attendee registration page', 'QR code ticketing check-ins', 'Check-in validation'];
      assumptions = ['One QR code per ticket', 'Organizer manages their own events'];
    } else if (lowercasePrompt.includes('notion for doctors')) {
      appName = 'MedNote';
      appType = 'content_platform';
      entities = ['Patient', 'Consultation', 'MedicalRecord', 'Template'];
      features = ['Doctor workspace', 'Patient chart histories', 'Rich-text clinical notes templates', 'Medical file attachments'];
      assumptions = [
        'HIPAA compliant database segmentation by Tenant ID (Doctor Clinic)',
        'Consultations require Patient relationship'
      ];
    } else if (lowercasePrompt.includes('an app.')) {
      appName = 'Minimal App';
      appType = 'custom';
      entities = ['Item'];
      features = ['Basic list viewing', 'Item submission form'];
      assumptions = ['Standard generic dashboard default', 'No external integrations requested'];
    } else {
      appName = 'Custom App';
      appType = 'custom';
      entities = ['User', 'Record'];
      features = ['Dashboard visualization', 'CRUD records management'];
      assumptions = ['Generic fallback settings applied'];
    }

    // Integrations detection
    if (lowercasePrompt.includes('slack')) integrations.push('slack');
    if (lowercasePrompt.includes('whatsapp')) integrations.push('whatsapp');
    if (lowercasePrompt.includes('stripe')) integrations.push('stripe');
    if (lowercasePrompt.includes('gmail') || lowercasePrompt.includes('email')) integrations.push('gmail');
    if (lowercasePrompt.includes('jira')) integrations.push('jira');
    if (lowercasePrompt.includes('google sheet')) integrations.push('google_sheets');

    return JSON.stringify({
      appName,
      appType,
      features,
      entities,
      integrationsRequested: integrations,
      assumptions
    }, null, 2);
  }

  if (stage === 'schema_generation') {
    const intent = inputData as any;
    const entities = intent?.entities || ['User', 'Record'];
    
    const hasEntity = (tName: string) => entities.some((e: string) => e.toLowerCase() === tName.toLowerCase());

    const schema = entities.map((ent: string) => {
      const name = ent.charAt(0).toUpperCase() + ent.slice(1);
      const tableName = name.toLowerCase() + 's';
      
      const fields = [
        { name: 'id', type: 'string', nullable: false, isRelation: false, isPrimary: true, isUnique: true },
        { name: 'tenantId', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false },
        { name: 'createdAt', type: 'datetime', nullable: false, isRelation: false, isPrimary: false, isUnique: false }
      ];

      const relations: any[] = [];

      // Dynamic field generation based on entity names
      if (name === 'Lead') {
        fields.push({ name: 'name', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        fields.push({ name: 'email', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: true });
        fields.push({ name: 'status', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        if (hasEntity('Agent')) {
          fields.push({ name: 'agentId', type: 'string', nullable: true, isRelation: true, isPrimary: false, isUnique: false });
          relations.push({ type: 'belongsTo', target: 'Agent', foreignKey: 'agentId', onDelete: 'SET_NULL' });
        }
      } else if (name === 'Agent') {
        fields.push({ name: 'name', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        fields.push({ name: 'email', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: true });
        if (hasEntity('Lead')) {
          relations.push({ type: 'hasMany', target: 'Lead', foreignKey: 'agentId', onDelete: 'CASCADE' });
        }
        if (hasEntity('Deal')) {
          relations.push({ type: 'hasMany', target: 'Deal', foreignKey: 'agentId', onDelete: 'CASCADE' });
        }
      } else if (name === 'Property') {
        fields.push({ name: 'address', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        fields.push({ name: 'price', type: 'number', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        if (hasEntity('Deal')) {
          relations.push({ type: 'hasMany', target: 'Deal', foreignKey: 'propertyId', onDelete: 'RESTRICT' });
        }
      } else if (name === 'Deal') {
        fields.push({ name: 'title', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        fields.push({ name: 'status', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        if (hasEntity('Agent')) {
          fields.push({ name: 'agentId', type: 'string', nullable: false, isRelation: true, isPrimary: false, isUnique: false });
          relations.push({ type: 'belongsTo', target: 'Agent', foreignKey: 'agentId', onDelete: 'RESTRICT' });
        }
        if (hasEntity('Property')) {
          fields.push({ name: 'propertyId', type: 'string', nullable: false, isRelation: true, isPrimary: false, isUnique: false });
          relations.push({ type: 'belongsTo', target: 'Property', foreignKey: 'propertyId', onDelete: 'RESTRICT' });
        }
        if (hasEntity('Lead')) {
          fields.push({ name: 'leadId', type: 'string', nullable: false, isRelation: true, isPrimary: false, isUnique: false });
          relations.push({ type: 'belongsTo', target: 'Lead', foreignKey: 'leadId', onDelete: 'RESTRICT' });
        }
      } else if (name === 'Task') {
        fields.push({ name: 'title', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        fields.push({ name: 'dueDate', type: 'datetime', nullable: true, isRelation: false, isPrimary: false, isUnique: false });
        fields.push({ name: 'priority', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        fields.push({ name: 'status', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        if (hasEntity('User')) {
          fields.push({ name: 'assigneeId', type: 'string', nullable: true, isRelation: true, isPrimary: false, isUnique: false });
          relations.push({ type: 'belongsTo', target: 'User', foreignKey: 'assigneeId', onDelete: 'SET_NULL' });
        }
      } else if (name === 'User') {
        fields.push({ name: 'name', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        fields.push({ name: 'email', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: true });
        if (hasEntity('Task')) {
          relations.push({ type: 'hasMany', target: 'Task', foreignKey: 'assigneeId', onDelete: 'CASCADE' });
        }
      } else if (name === 'Product') {
        fields.push({ name: 'name', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        fields.push({ name: 'sku', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: true });
        fields.push({ name: 'stockLevel', type: 'number', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
      } else if (name === 'Employee') {
        fields.push({ name: 'name', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        fields.push({ name: 'role', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        if (hasEntity('LeaveRequest')) {
          relations.push({ type: 'hasMany', target: 'LeaveRequest', foreignKey: 'employeeId', onDelete: 'CASCADE' });
        }
      } else if (name === 'LeaveRequest') {
        fields.push({ name: 'startDate', type: 'datetime', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        fields.push({ name: 'status', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        if (hasEntity('Employee')) {
          fields.push({ name: 'employeeId', type: 'string', nullable: false, isRelation: true, isPrimary: false, isUnique: false });
          relations.push({ type: 'belongsTo', target: 'Employee', foreignKey: 'employeeId', onDelete: 'CASCADE' });
        }
      } else if (name === 'Order') {
        fields.push({ name: 'orderNumber', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: true });
        fields.push({ name: 'totalAmount', type: 'number', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        if (hasEntity('Customer')) {
          fields.push({ name: 'customerId', type: 'string', nullable: false, isRelation: true, isPrimary: false, isUnique: false });
          relations.push({ type: 'belongsTo', target: 'Customer', foreignKey: 'customerId', onDelete: 'RESTRICT' });
        }
      } else if (name === 'Customer') {
        fields.push({ name: 'name', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
        fields.push({ name: 'email', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: true });
        if (hasEntity('Order')) {
          relations.push({ type: 'hasMany', target: 'Order', foreignKey: 'customerId', onDelete: 'CASCADE' });
        }
      } else {
        // generic
        fields.push({ name: 'name', type: 'string', nullable: false, isRelation: false, isPrimary: false, isUnique: false });
      }

      return {
        name,
        tableName,
        fields,
        relations
      };
    });

    // Make relations bidirectionally consistent for Mock
    schema.forEach((ent: any) => {
      ent.relations.forEach((rel: any) => {
        const targetEnt = schema.find((e: any) => e.name === rel.target);
        if (targetEnt) {
          const hasBackRel = targetEnt.relations.some((r: any) => r.target === ent.name && r.foreignKey === rel.foreignKey);
          if (!hasBackRel) {
            const backType = rel.type === 'belongsTo' ? 'hasMany' : 'belongsTo';
            targetEnt.relations.push({
              type: backType,
              target: ent.name,
              foreignKey: rel.foreignKey,
              onDelete: rel.type === 'belongsTo' ? 'CASCADE' : 'RESTRICT'
            });
          }
        }
      });
    });

    return JSON.stringify(schema, null, 2);
  }

  if (stage === 'spec_generation') {
    const dataSchema = inputData as any[];
    const integrations = lowercasePrompt.includes('whatsapp') ? ['whatsapp'] : [];
    if (lowercasePrompt.includes('slack')) integrations.push('slack');
    if (lowercasePrompt.includes('stripe')) integrations.push('stripe');
    if (lowercasePrompt.includes('gmail') || lowercasePrompt.includes('email')) integrations.push('gmail');
    if (lowercasePrompt.includes('jira')) integrations.push('jira');
    if (lowercasePrompt.includes('google sheet')) integrations.push('google_sheets');

    const firstEntity = dataSchema[0]?.name || 'Record';

    const pages = dataSchema.map((ent: any) => ({
      name: `${ent.name} Dashboard`,
      route: `/${ent.tableName}`,
      layout: 'dashboard' as 'list' | 'detail' | 'dashboard' | 'settings',
      boundEntity: ent.name,
      components: ['table', 'form'] as any[]
    }));

    // Add settings page
    pages.push({
      name: 'System Settings',
      route: '/settings',
      layout: 'settings' as 'list' | 'detail' | 'dashboard' | 'settings',
      boundEntity: firstEntity,
      components: ['form'] as any[]
    });

    // Generates API endpoints. Note: "Every page must have at least one corresponding API endpoint"
    const apiEndpoints: any[] = [];
    dataSchema.forEach((ent: any) => {
      apiEndpoints.push({
        path: `/api/${ent.tableName}`,
        method: 'GET',
        handlerDescription: `List all ${ent.tableName}`,
        boundEntity: ent.name,
        authRequired: 'Y',
        rateLimitFlag: false
      });
      apiEndpoints.push({
        path: `/api/${ent.tableName}`,
        method: 'POST',
        handlerDescription: `Create new ${ent.name}`,
        boundEntity: ent.name,
        authRequired: 'Y',
        rateLimitFlag: true
      });
    });

    // System settings endpoint for the settings page
    apiEndpoints.push({
      path: '/api/settings',
      method: 'GET',
      handlerDescription: 'Fetch application settings',
      boundEntity: firstEntity,
      authRequired: 'Y',
      rateLimitFlag: false
    });

    const roles = ['admin', 'manager', 'user'];
    const permissions: Record<string, any> = {};
    roles.forEach(role => {
      permissions[role] = {};
      dataSchema.forEach((ent: any) => {
        permissions[role][ent.name] = {
          read: true,
          write: role === 'admin' || role === 'manager',
          delete: role === 'admin'
        };
      });
    });

    const integrationHooks: any[] = [];
    const workflowStubs: any[] = [];

    // Trigger-to-action workflow mapping based on prompt
    if (lowercasePrompt.includes('whatsapp') && dataSchema.some(e => e.name === 'Deal')) {
      integrationHooks.push({ integrationId: 'whatsapp', trigger: 'status_changed', action: 'send_template_message' });
      workflowStubs.push({
        name: 'Send WhatsApp Alert on Deal Close',
        trigger: {
          entity: 'Deal',
          event: 'status_changed',
          condition: 'status === "closed"'
        },
        integration: 'whatsapp',
        action: 'send_template_message',
        payload: {
          to: '{{Agent.phone}}',
          templateName: 'deal_closed_notification',
          variables: {
            dealTitle: '{{Deal.title}}',
            dealValue: '{{Deal.value}}'
          }
        }
      });
    }

    if (lowercasePrompt.includes('slack') && dataSchema.some(e => e.name === 'Task')) {
      integrationHooks.push({ integrationId: 'slack', trigger: 'task_event', action: 'send_channel_message' });
      workflowStubs.push({
        name: 'Slack Notification for Overdue Task',
        trigger: {
          entity: 'Task',
          event: 'status_changed',
          condition: 'isOverdue === true'
        },
        integration: 'slack',
        action: 'send_channel_message',
        payload: {
          channel: '#engineering-alerts',
          text: 'Task "{{Task.title}}" assigned to {{User.name}} is OVERDUE.'
        }
      });
    }

    if (lowercasePrompt.includes('slack') && dataSchema.some(e => e.name === 'LeaveRequest')) {
      integrationHooks.push({ integrationId: 'slack', trigger: 'record_updated', action: 'send_channel_message' });
      workflowStubs.push({
        name: 'Notify Manager on Slack Approved Leave',
        trigger: {
          entity: 'LeaveRequest',
          event: 'updated',
          condition: 'status === "approved"'
        },
        integration: 'slack',
        action: 'send_channel_message',
        payload: {
          channel: '#hr-approvals',
          text: 'Leave request for {{Employee.name}} has been APPROVED.'
        }
      });
    }

    if (lowercasePrompt.includes('stripe') && dataSchema.some(e => e.name === 'Order')) {
      integrationHooks.push({ integrationId: 'stripe', trigger: 'payment_event', action: 'charge_card' });
      workflowStubs.push({
        name: 'Stripe Payment Processing',
        trigger: {
          entity: 'Order',
          event: 'created'
        },
        integration: 'stripe',
        action: 'charge_card',
        payload: {
          customerId: '{{Customer.stripeCustomerId}}',
          amountCents: '{{Order.totalAmount}}',
          currency: 'usd'
        }
      });
    }

    if ((lowercasePrompt.includes('gmail') || lowercasePrompt.includes('email')) && dataSchema.some(e => e.name === 'Order')) {
      integrationHooks.push({ integrationId: 'gmail', trigger: 'record_event', action: 'send_email' });
      workflowStubs.push({
        name: 'Gmail Order Confirmation',
        trigger: {
          entity: 'Order',
          event: 'created'
        },
        integration: 'gmail',
        action: 'send_email',
        payload: {
          to: '{{Customer.email}}',
          subject: 'Your Order Confirmation',
          body: 'Hi {{Customer.name}}, your order #{{Order.orderNumber}} has been placed successfully.'
        }
      });
    }

    if ((lowercasePrompt.includes('gmail') || lowercasePrompt.includes('email')) && dataSchema.some(e => e.name === 'Product')) {
      integrationHooks.push({ integrationId: 'gmail', trigger: 'record_event', action: 'send_email' });
      workflowStubs.push({
        name: 'Email Warning on Low Stock',
        trigger: {
          entity: 'Product',
          event: 'updated',
          condition: 'stockLevel < 10'
        },
        integration: 'gmail',
        action: 'send_email',
        payload: {
          to: 'warehouse-manager@company.com',
          subject: 'LOW STOCK WARNING',
          body: 'Product {{Product.name}} is low on stock: only {{Product.stockLevel}} items remaining.'
        }
      });
    }

    if (lowercasePrompt.includes('whatsapp') && dataSchema.some(e => e.name === 'Registration')) {
      integrationHooks.push({ integrationId: 'whatsapp', trigger: 'user_action', action: 'send_template_message' });
      workflowStubs.push({
        name: 'Send WhatsApp QR Confirmation at check-in',
        trigger: {
          entity: 'Registration',
          event: 'created'
        },
        integration: 'whatsapp',
        action: 'send_template_message',
        payload: {
          to: '{{Attendee.phone}}',
          templateName: 'event_registration_qr',
          variables: {
            attendeeName: '{{Attendee.name}}',
            eventName: '{{Event.name}}'
          }
        }
      });
    }

    if (lowercasePrompt.includes('jira') && dataSchema.some(e => e.name === 'Task')) {
      integrationHooks.push({ integrationId: 'jira', trigger: 'task_event', action: 'create_issue' });
      workflowStubs.push({
        name: 'Sync Tasks to Jira Project',
        trigger: {
          entity: 'Task',
          event: 'created'
        },
        integration: 'jira',
        action: 'create_issue',
        payload: {
          projectKey: 'ENG',
          summary: '{{Task.title}}',
          issueType: 'Task'
        }
      });
    }

    return JSON.stringify({
      pages,
      apiEndpoints,
      authRules: {
        roles,
        permissions
      },
      integrationHooks,
      workflowStubs
    }, null, 2);
  }

  return '{}';
}

export async function callGateway(route: ModelRoute, messages: ChatMessage[], stage: string, originalPrompt: string, inputData?: any): Promise<GatewayResponse> {
  const startTime = Date.now();
  const provider = route.provider.toLowerCase();
  const model = route.model;

  // 1. Check for API Keys to decide Mock vs Real
  let actualProvider = provider;
  let hasKey = false;
  
  if (provider === 'openai' && process.env.OPENAI_API_KEY) hasKey = true;
  else if (provider === 'anthropic' && process.env.ANTHROPIC_API_KEY) hasKey = true;
  else if (provider === 'groq' && process.env.GROQ_API_KEY) hasKey = true;
  else if (provider === 'gemini' && process.env.GEMINI_API_KEY) hasKey = true;
  else if (provider === 'google_ai' && process.env.GOOGLE_AI_API_KEY) hasKey = true;
  else if (provider === 'deepseek' && process.env.DEEPSEEK_API_KEY) hasKey = true;
  else if (provider === 'openrouter' && process.env.OPENROUTER_API_KEY) hasKey = true;
  else if (provider === 'mistral' && process.env.MISTRAL_API_KEY) hasKey = true;

  // If key is missing, fall back to mock
  if (!hasKey) {
    actualProvider = 'mock';
  }

  if (actualProvider === 'mock') {
    // Artificial latency for premium progress realism (300-800ms)
    await new Promise(resolve => setTimeout(resolve, 300 + Math.random() * 500));
    
    const text = generateMockResponse(stage, originalPrompt, inputData);
    const inTokens = estimateTokens(messages.map(m => m.content).join(' '));
    const outTokens = estimateTokens(text);
    const latencyMs = Date.now() - startTime;
    
    return {
      text,
      provider: 'mock',
      model: 'mock-model',
      tokens: { input: inTokens, output: outTokens },
      costUsd: 0.0,
      latencyMs
    };
  }

  // Define actual API requests
  const promptText = messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join('\n');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  let body: string = '';
  let url = '';

  try {
    if (provider === 'openai') {
      url = 'https://api.openai.com/v1/chat/completions';
      headers['Authorization'] = `Bearer ${process.env.OPENAI_API_KEY}`;
      body = JSON.stringify({
        model,
        messages,
        response_format: { type: 'json_object' }
      });
    } else if (provider === 'groq') {
      url = 'https://api.groq.com/openai/v1/chat/completions';
      headers['Authorization'] = `Bearer ${process.env.GROQ_API_KEY}`;
      body = JSON.stringify({
        model,
        messages,
        response_format: { type: 'json_object' }
      });
    } else if (provider === 'deepseek') {
      url = 'https://api.deepseek.com/v1/chat/completions';
      headers['Authorization'] = `Bearer ${process.env.DEEPSEEK_API_KEY}`;
      body = JSON.stringify({
        model,
        messages,
        response_format: { type: 'json_object' }
      });
    } else if (provider === 'mistral') {
      url = 'https://api.mistral.ai/v1/chat/completions';
      headers['Authorization'] = `Bearer ${process.env.MISTRAL_API_KEY}`;
      body = JSON.stringify({
        model,
        messages,
        response_format: { type: 'json_object' }
      });
    } else if (provider === 'openrouter') {
      url = 'https://openrouter.ai/api/v1/chat/completions';
      headers['Authorization'] = `Bearer ${process.env.OPENROUTER_API_KEY}`;
      headers['HTTP-Referer'] = 'http://localhost:3000';
      headers['X-Title'] = 'OneAtlas AppSpec Pipeline';
      body = JSON.stringify({
        model,
        messages
      });
    } else if (provider === 'anthropic') {
      url = 'https://api.anthropic.com/v1/messages';
      headers['x-api-key'] = process.env.ANTHROPIC_API_KEY || '';
      headers['anthropic-version'] = '2023-06-01';
      body = JSON.stringify({
        model,
        messages: messages.map(m => ({ role: m.role === 'system' ? 'user' : m.role, content: m.content })),
        max_tokens: 4000
      });
    } else if (provider === 'gemini' || provider === 'google_ai') {
      const key = provider === 'gemini' ? process.env.GEMINI_API_KEY : process.env.GOOGLE_AI_API_KEY;
      url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
      
      // Map chat messages to Gemini parts
      const contents = messages.map(m => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.content }]
      }));
      
      body = JSON.stringify({
        contents,
        generationConfig: {
          responseMimeType: 'application/json'
        }
      });
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body
    });

    if (!response.ok) {
      const errorMsg = await response.text();
      throw new Error(`API returned status ${response.status}: ${errorMsg}`);
    }

    const resJson = await response.json();
    let text = '';
    let inputTokens = 0;
    let outputTokens = 0;

    // Parse specific formats
    if (['openai', 'groq', 'deepseek', 'mistral', 'openrouter'].includes(provider)) {
      text = resJson.choices?.[0]?.message?.content || '';
      inputTokens = resJson.usage?.prompt_tokens || estimateTokens(promptText);
      outputTokens = resJson.usage?.completion_tokens || estimateTokens(text);
    } else if (provider === 'anthropic') {
      text = resJson.content?.[0]?.text || '';
      inputTokens = resJson.usage?.input_tokens || estimateTokens(promptText);
      outputTokens = resJson.usage?.output_tokens || estimateTokens(text);
    } else if (provider === 'gemini' || provider === 'google_ai') {
      text = resJson.candidates?.[0]?.content?.parts?.[0]?.text || '';
      inputTokens = estimateTokens(promptText); // Gemini returns usage in some APIs, fallback to estimate
      outputTokens = estimateTokens(text);
    }

    const latencyMs = Date.now() - startTime;
    
    // Cost calculation
    const modelRates = COST_TABLE[model] || { inputPerMillion: 0, outputPerMillion: 0 };
    const costUsd = (inputTokens / 1000000) * modelRates.inputPerMillion + (outputTokens / 1000000) * modelRates.outputPerMillion;

    return {
      text,
      provider,
      model,
      tokens: { input: inputTokens, output: outputTokens },
      costUsd,
      latencyMs
    };

  } catch (error: any) {
    console.error(`Gateway error on provider ${provider}:`, error);
    throw error;
  }
}
