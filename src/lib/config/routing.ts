export interface ModelRoute {
  provider: string; // 'openai' | 'anthropic' | 'groq' | 'gemini' | 'google_ai' | 'deepseek' | 'openrouter' | 'mistral' | 'mock'
  model: string;
}

export interface StageRouteConfig {
  primary: ModelRoute;
  fallback: ModelRoute;
  routingLogic: {
    costThreshold?: number; // USD limit
    latencyThresholdMs?: number;
    preferSpeed: boolean;
  };
}

export interface CostRate {
  inputPerMillion: number; // in USD
  outputPerMillion: number; // in USD
}

export const COST_TABLE: Record<string, CostRate> = {
  // OpenAI
  'gpt-4o': { inputPerMillion: 5.00, outputPerMillion: 15.00 },
  'gpt-4o-mini': { inputPerMillion: 0.15, outputPerMillion: 0.60 },
  
  // Anthropic
  'claude-3-5-sonnet': { inputPerMillion: 3.00, outputPerMillion: 15.00 },
  'claude-3-haiku': { inputPerMillion: 0.25, outputPerMillion: 1.25 },
  
  // Gemini (Google AI / Vertex / Gemini API)
  'gemini-1.5-pro': { inputPerMillion: 3.50, outputPerMillion: 10.50 },
  'gemini-1.5-flash': { inputPerMillion: 0.075, outputPerMillion: 0.30 },
  
  // Groq
  'llama-3.1-70b-versatile': { inputPerMillion: 0.59, outputPerMillion: 0.79 },
  'mixtral-8x7b-32768': { inputPerMillion: 0.27, outputPerMillion: 0.27 },
  
  // DeepSeek
  'deepseek-chat': { inputPerMillion: 0.14, outputPerMillion: 0.28 },
  
  // Mistral
  'mistral-large-latest': { inputPerMillion: 2.00, outputPerMillion: 6.00 },
  'open-mistral-7b': { inputPerMillion: 0.25, outputPerMillion: 0.25 },
  
  // Fallbacks / OpenRouter (uses equivalent pricing)
  'openrouter/openai/gpt-4o': { inputPerMillion: 5.00, outputPerMillion: 15.00 },
  'openrouter/anthropic/claude-3.5-sonnet': { inputPerMillion: 3.00, outputPerMillion: 15.00 },
  'openrouter/meta/llama-3.1-70b': { inputPerMillion: 0.52, outputPerMillion: 0.75 },
  
  // Mock Mode
  'mock-model': { inputPerMillion: 0.00, outputPerMillion: 0.00 }
};

export const ROUTING_CONFIG: Record<string, StageRouteConfig> = {
  intent_extraction: {
    primary: { provider: 'groq', model: 'llama-3.1-70b-versatile' },
    fallback: { provider: 'openai', model: 'gpt-4o-mini' },
    routingLogic: {
      preferSpeed: true,
      latencyThresholdMs: 3000
    }
  },
  schema_generation: {
    primary: { provider: 'openai', model: 'gpt-4o' },
    fallback: { provider: 'gemini', model: 'gemini-1.5-pro' },
    routingLogic: {
      preferSpeed: false,
      costThreshold: 0.10
    }
  },
  spec_generation: {
    primary: { provider: 'openai', model: 'gpt-4o' },
    fallback: { provider: 'anthropic', model: 'claude-3-5-sonnet' },
    routingLogic: {
      preferSpeed: false,
      costThreshold: 0.15
    }
  },
  repair: {
    // Falls back to same provider/model that failed, then escalates
    primary: { provider: 'openai', model: 'gpt-4o' },
    fallback: { provider: 'openrouter', model: 'openrouter/openai/gpt-4o' },
    routingLogic: {
      preferSpeed: false
    }
  }
};
