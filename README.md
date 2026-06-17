# OneAtlas AppSpec Generation Pipeline

OneAtlas is an AI-native software creation platform. This repository implements a multi-stage AI generation pipeline that converts natural language application requirements into validated, machine-readable application specifications (AppSpec) ready for code generation.

---

## ⚡ Quick Start (Run Locally in under 5 mins)

### 1. Clone & Install Dependencies
Ensure you have Node.js (v18+) and npm installed. Run these commands:
```bash
npm install
```

### 2. Configure Environment Variables
Create a `.env` file in the root directory:
```bash
# Gateway API Keys (At least 3 required for live API routing. If none are provided, the system falls back to a rule-based mock model solver).
OPENAI_API_KEY=your_openai_key
ANTHROPIC_API_KEY=your_anthropic_key
GROQ_API_KEY=your_groq_key
GEMINI_API_KEY=your_gemini_key
GOOGLE_AI_API_KEY=your_google_ai_key
DEEPSEEK_API_KEY=your_deepseek_key
OPENROUTER_API_KEY=your_openrouter_key
MISTRAL_API_KEY=your_mistral_key
```

### 3. Run the Development Server
Launch the Next.js local server:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3050) (or the port specified in terminal) in your browser to view the interactive dashboard.

### 4. Execute the Evaluation Runner
Execute the preconfigured evaluation suite against all 12 target prompts (7 standard + 5 edge cases):
```bash
npm run run-evals
```
This script runs the pipeline for all prompts, saves the structured results metrics to `evaluation_log.json`, and saves the analysis report to `evaluation_summary.md`.

---

## 📐 Pipeline Architecture

The generation process is divided into three isolated compile stages, with a **Validation Layer** and **Repair Engine** protecting each transition boundary:

```
[User Prompt]
      │
      ▼
┌──────────────┐      Invalid Output     ┌──────────────┐
│   Stage 1:   │ ──────────────────────> │    Repair    │
│    Intent    │ <────────────────────── │    Engine    │
└──────────────┘    Deterministic Fix    └──────────────┘
      │ Valid Intent (AppIntent)
      ▼
┌──────────────┐      Invalid Output     ┌──────────────┐
│   Stage 2:   │ ──────────────────────> │    Repair    │
│    Schema    │ <────────────────────── │    Engine    │
└──────────────┘    Deterministic Fix    └──────────────┘
      │ Valid Schema (DataSchema)
      ▼
┌──────────────┐      Invalid Output     ┌──────────────┐
│   Stage 3:   │ ──────────────────────> │    Repair    │
│   AppSpec    │ <────────────────────── │    Engine    │
└──────────────┘    Deterministic Fix    └──────────────┘
      │ Valid Specs (AppSpec)
      ▼
[ SSE Streaming API & React Dashboard ]
```

1. **Stage 1: Intent Extraction**
   - **Input**: Natural language prompt.
   - **Output**: `AppIntent` Zod structure. Extracts intent into an MVP app description (app name, type, features, integrations requested, and mvp assumptions).
2. **Stage 2: Schema Generation**
   - **Input**: `AppIntent`.
   - **Output**: `DataSchema` (Entity lists). Injects required `tenantId` fields, primary keys, and relations. Custom validation checks relation bidirectional graph consistency.
3. **Stage 3: App Spec Generation**
   - **Input**: `DataSchema`.
   - **Output**: `AppSpec` structure (pages, API routes, auth matrix, integration hooks, workflow stubs). Ensures every page has bound endpoints, and workflows reference valid integrations/actions.

### 🛠️ Verification & Fail-Safes

- **Validation Engine**: Performs structural Zod parsing and custom semantic checks (bidirectional relation checks, Page-API consistency, role mapping checks, and integration registry checks) at each boundary.
- **Repair Engine**: Applies programmatic, deterministic repair strategies:
  1. *Structural Repair*: Fixes JSON formatting, closes brackets, strips markdown wraps, and fills typed default fallback structures.
  2. *Field Repair*: Injects missing fields (such as `tenantId`), normalizes table names to `snake_case`, and ensures entity constraints.
  3. *Consistency Repair*: Filters out broken database relationships pointing to non-existent target entities, auto-inserts missing inverse bidirectional relations, and generates matching CRUD API endpoints for pages missing them.
- **Correction Reprompting**: If programmatic repairs fail to resolve validation errors, the pipeline triggers exactly one targeted correction re-prompt showing the validator output, before escalating to fallback models.
- **Universal Provider Fallback**: Automatically fallbacks from Primary Model → Fallback Model → OpenRouter → Mock Mode, ensuring the system remains resilient.

---

## 🔗 Integrations Registry

All integration hooks and workflow stubs are strictly validated against a central registry mapping trigger events to REST action parameters.

### Implemented Integrations (5)
These integrations are fully modeled with triggers, actions, input schemas, and validation logic:
1. **Slack**: Actions to send channel messages, send direct DMs, and post Block Kit layouts.
2. **WhatsApp (via Twilio)**: Actions to send template messages and custom notifications.
3. **Stripe**: Actions to register customers, charge cards, and manage plan subscriptions.
4. **Gmail**: Actions to send emails and create Google Calendar events.
5. **Jira**: Actions to create tickets, assign users, and transition statuses.

### Stubbed Integrations
Other requested systems (such as *Salesforce, HubSpot, Notion, Airtable, Webhooks, Google Sheets, GitHub, and Zapier*) are registered as stubs with triggers, actions, and documentation notes.
