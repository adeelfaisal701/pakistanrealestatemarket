# Listing availability rollout

The advertisement remains the source of publication dates and listing validity. Existing advertisements with a valid original `publishedAt` use that timestamp plus 14 days when `expiresAt` is absent. Records without a usable publication timestamp require review before they can be shown publicly. A property with no advertisement still follows the existing advertisement submission and approval workflow.

Production disables automatic index creation. The existing index migration includes the availability-event unique key, history lookup, and advertisement deadline and reconciliation indexes. Review the index plan and verify it against a dedicated test database before requesting approval for the production index migration. The runner verifies existing definitions and reports conflicts and duplicates. It does not drop indexes. Confirm the unique event and notification keys are present before enabling expiry processing on production replicas.

No data backfill is needed for dated legacy advertisements. Expiry reconciliation runs in bounded batches and keeps property records and moderation flags intact. Legacy records with unknown publication dates should be reviewed individually using their publication history. Do not infer dates from deployment time or from advertisement submission time.
