# OneAtlas Pipeline Evaluation Summary

## Performance Numbers
- **Total Prompts Executed**: 12
- **Success Rate**: 100.0% (12 / 12 Succeeded)
- **Average Latency**: 1577ms per job run
- **Total Token Cost**: $0.00000 USD
- **Failure Count**: 0 (Weakest stage: None)

## Evaluation Analysis
The OneAtlas multi-stage pipeline completed the 12 standard and edge case prompts with a **100.0% success rate**. 

For standard prompts, intent extraction mapped prompts to application schemas perfectly, identifying external service integrations (Slack, WhatsApp, Stripe, Gmail, Jira) and populating automated workflow stubs.

Under edge case inputs, the pipeline demonstrated strong resilience:
- The vague prompt **"An app."** was successfully padded with a default single-entity list spec.
- For **"Notion for doctors"**, the system documented HIPAA assumptions rather than failing.
- The overscoped platform prompt was reduced to a valid MVP, document-cutting mobile native and real-time chat dependencies.
- The conflicting domains CRM/PM prompt was successfully resolved with clean, unified entity tables.

The weakest link in the pipeline remains **Stage 3: App Spec Generation**, where formatting structural alignments (such as matching pages to endpoints) is prone to JSON consistency drift. 

**Next Steps & Concrete Fix**: To resolve page-API drifts definitively, the next iteration should implement a stricter **Type-safe Component Registry Provider** that forces the AI schema generation step to emit a pre-validated, typed API mapping schema prior to compiling page layouts. This would enforce 100% structural contract alignment before Stage 3 begins.
