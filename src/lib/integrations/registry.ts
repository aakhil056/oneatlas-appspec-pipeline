export interface TriggerDescriptor {
  id: string;
  displayName: string;
  description: string;
}

export interface ActionDescriptor {
  id: string;
  displayName: string;
  description: string;
  inputSchema: Record<string, { type: 'string' | 'number' | 'boolean' | 'object'; required: boolean; description: string }>;
  outputSchema: Record<string, { type: 'string' | 'number' | 'boolean' | 'object' }>;
}

export interface Integration {
  id: string;
  displayName: string;
  authType: 'oauth2' | 'api_key' | 'webhook_secret' | 'none';
  triggers: TriggerDescriptor[];
  actions: ActionDescriptor[];
  isImplemented: boolean;
}

export const INTEGRATION_REGISTRY: Record<string, Integration> = {
  slack: {
    id: 'slack',
    displayName: 'Slack',
    authType: 'oauth2',
    isImplemented: true,
    triggers: [
      { id: 'record_created', displayName: 'Record Created', description: 'Triggers when a record is created' },
      { id: 'record_updated', displayName: 'Record Updated', description: 'Triggers when a record is updated' },
      { id: 'status_changed', displayName: 'Status Changed', description: 'Triggers when a record status field changes' }
    ],
    actions: [
      {
        id: 'send_channel_message',
        displayName: 'Send Channel Message',
        description: 'Send a message to a public or private Slack channel',
        inputSchema: {
          channel: { type: 'string', required: true, description: 'Channel name or ID (e.g., #general)' },
          text: { type: 'string', required: true, description: 'Message content' }
        },
        outputSchema: {
          ts: { type: 'string' },
          channel: { type: 'string' }
        }
      },
      {
        id: 'send_dm',
        displayName: 'Send DM',
        description: 'Send a direct message to a user by email or username',
        inputSchema: {
          userId: { type: 'string', required: true, description: 'User ID, email, or username' },
          text: { type: 'string', required: true, description: 'Message content' }
        },
        outputSchema: {
          ts: { type: 'string' }
        }
      },
      {
        id: 'post_formatted_block',
        displayName: 'Post Formatted Block',
        description: 'Post rich Slack Block Kit layout messages',
        inputSchema: {
          channel: { type: 'string', required: true, description: 'Channel ID' },
          blocks: { type: 'object', required: true, description: 'Array of Slack block elements' }
        },
        outputSchema: {
          ts: { type: 'string' }
        }
      }
    ]
  },
  whatsapp: {
    id: 'whatsapp',
    displayName: 'WhatsApp (via Twilio)',
    authType: 'api_key',
    isImplemented: true,
    triggers: [
      { id: 'user_action', displayName: 'User Action', description: 'Triggers on custom user click/event' },
      { id: 'status_changed', displayName: 'Status Changed', description: 'Triggers when a status closes or moves' }
    ],
    actions: [
      {
        id: 'send_template_message',
        displayName: 'Send Template Message',
        description: 'Send a pre-approved WhatsApp template message',
        inputSchema: {
          to: { type: 'string', required: true, description: 'Recipient phone number with country code' },
          templateName: { type: 'string', required: true, description: 'Name of approved template' },
          variables: { type: 'object', required: true, description: 'Template variables key-value mappings' }
        },
        outputSchema: {
          messageSid: { type: 'string' },
          status: { type: 'string' }
        }
      },
      {
        id: 'send_notification',
        displayName: 'Send Custom Notification',
        description: 'Send a custom WhatsApp text alert',
        inputSchema: {
          to: { type: 'string', required: true, description: 'Recipient phone number' },
          body: { type: 'string', required: true, description: 'Text message body' }
        },
        outputSchema: {
          messageSid: { type: 'string' }
        }
      }
    ]
  },
  stripe: {
    id: 'stripe',
    displayName: 'Stripe Payments',
    authType: 'api_key',
    isImplemented: true,
    triggers: [
      { id: 'subscription_event', displayName: 'Subscription Event', description: 'Triggers on plan updates, signups, cancellations' },
      { id: 'payment_event', displayName: 'Payment Event', description: 'Triggers on charge success, refunds, failures' }
    ],
    actions: [
      {
        id: 'create_customer',
        displayName: 'Create Customer',
        description: 'Register a customer in Stripe catalog',
        inputSchema: {
          email: { type: 'string', required: true, description: 'Customer email' },
          name: { type: 'string', required: true, description: 'Customer full name' }
        },
        outputSchema: {
          customerId: { type: 'string' }
        }
      },
      {
        id: 'charge_card',
        displayName: 'Charge Card',
        description: 'Create a one-off payment charge',
        inputSchema: {
          customerId: { type: 'string', required: true, description: 'Stripe Customer ID' },
          amountCents: { type: 'number', required: true, description: 'Amount in cents (e.g. 1000 for $10.00)' },
          currency: { type: 'string', required: true, description: '3-letter currency code (e.g., usd)' }
        },
        outputSchema: {
          chargeId: { type: 'string' },
          paid: { type: 'boolean' }
        }
      },
      {
        id: 'manage_subscription',
        displayName: 'Manage Subscription',
        description: 'Create or update a subscription plan',
        inputSchema: {
          customerId: { type: 'string', required: true, description: 'Customer ID' },
          priceId: { type: 'string', required: true, description: 'Stripe Price ID' }
        },
        outputSchema: {
          subscriptionId: { type: 'string' },
          status: { type: 'string' }
        }
      }
    ]
  },
  gmail: {
    id: 'gmail',
    displayName: 'Gmail / Google Workspace',
    authType: 'oauth2',
    isImplemented: true,
    triggers: [
      { id: 'record_event', displayName: 'Record Event', description: 'Triggers on status triggers or cron time' }
    ],
    actions: [
      {
        id: 'send_email',
        displayName: 'Send Email',
        description: 'Send a formatted email message',
        inputSchema: {
          to: { type: 'string', required: true, description: 'Recipient email address' },
          subject: { type: 'string', required: true, description: 'Email subject line' },
          body: { type: 'string', required: true, description: 'Body text or HTML of the email' }
        },
        outputSchema: {
          messageId: { type: 'string' }
        }
      },
      {
        id: 'create_calendar_event',
        displayName: 'Create Calendar Event',
        description: 'Schedule a new event in Google Calendar',
        inputSchema: {
          summary: { type: 'string', required: true, description: 'Event title' },
          startTime: { type: 'string', required: true, description: 'ISO-8601 start timestamp' },
          endTime: { type: 'string', required: true, description: 'ISO-8601 end timestamp' },
          attendees: { type: 'string', required: false, description: 'Comma-separated emails' }
        },
        outputSchema: {
          eventId: { type: 'string' },
          htmlLink: { type: 'string' }
        }
      }
    ]
  },
  jira: {
    id: 'jira',
    displayName: 'Jira Software',
    authType: 'api_key',
    isImplemented: true,
    triggers: [
      { id: 'task_event', displayName: 'Task Event', description: 'Triggers when a task is updated or overdue' },
      { id: 'issue_event', displayName: 'Issue Event', description: 'Triggers on issue transitions' }
    ],
    actions: [
      {
        id: 'create_issue',
        displayName: 'Create Issue',
        description: 'Create a ticket or task in a Jira project',
        inputSchema: {
          projectKey: { type: 'string', required: true, description: 'Jira project identifier (e.g. ENG)' },
          summary: { type: 'string', required: true, description: 'Brief issue summary' },
          description: { type: 'string', required: false, description: 'Detailed ticket descriptions' },
          issueType: { type: 'string', required: true, description: 'Task, Bug, Story, or Epic' }
        },
        outputSchema: {
          issueKey: { type: 'string' },
          issueId: { type: 'string' }
        }
      },
      {
        id: 'update_status',
        displayName: 'Update Status',
        description: 'Transition issue to new workflow column',
        inputSchema: {
          issueKey: { type: 'string', required: true, description: 'Issue ID (e.g. ENG-123)' },
          statusName: { type: 'string', required: true, description: 'Target column state' }
        },
        outputSchema: {
          success: { type: 'boolean' }
        }
      }
    ]
  },
  // --- STUBBED INTEGRATIONS ---
  salesforce: {
    id: 'salesforce',
    displayName: 'Salesforce CRM (Stub)',
    authType: 'oauth2',
    isImplemented: false,
    triggers: [],
    actions: [
      {
        id: 'create_lead',
        displayName: 'Create Lead',
        description: 'Create a Salesforce CRM Lead (Stubbed)',
        inputSchema: {
          lastName: { type: 'string', required: true, description: 'Lead last name' },
          company: { type: 'string', required: true, description: 'Company name' }
        },
        outputSchema: {
          id: { type: 'string' }
        }
      }
    ]
  },
  hubspot: {
    id: 'hubspot',
    displayName: 'HubSpot (Stub)',
    authType: 'oauth2',
    isImplemented: false,
    triggers: [],
    actions: []
  },
  notion: {
    id: 'notion',
    displayName: 'Notion Workspace (Stub)',
    authType: 'api_key',
    isImplemented: false,
    triggers: [],
    actions: []
  },
  airtable: {
    id: 'airtable',
    displayName: 'Airtable (Stub)',
    authType: 'api_key',
    isImplemented: false,
    triggers: [],
    actions: []
  },
  webhook: {
    id: 'webhook',
    displayName: 'Generic Webhooks (Stub)',
    authType: 'webhook_secret',
    isImplemented: false,
    triggers: [],
    actions: []
  },
  google_sheets: {
    id: 'google_sheets',
    displayName: 'Google Sheets (Stub)',
    authType: 'oauth2',
    isImplemented: false,
    triggers: [],
    actions: []
  },
  github: {
    id: 'github',
    displayName: 'GitHub Actions (Stub)',
    authType: 'oauth2',
    isImplemented: false,
    triggers: [],
    actions: []
  },
  zapier: {
    id: 'zapier',
    displayName: 'Zapier Webhooks (Stub)',
    authType: 'none',
    isImplemented: false,
    triggers: [],
    actions: []
  }
};
