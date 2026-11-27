# Phase 4 — native agent business tools

Implemented at source level on 2026-11-19. Read this alongside `PHASE_4_AGENT_AUDIT.md`, which records the mandatory pre-implementation audit, website feature inventory, exact backend contracts, limits and missing API support. The audit remains a historical record of the approval gate; the user subsequently explicitly approved its exact agent-index adapter change.

## Files

Only existing file modified: `mobile/src/app/agent/index.tsx`. Its placeholder import/render was replaced with `AgentWorkspace`, exactly as approved. No other Phase 0–3 source or test was changed. The new integrity fixture records the 144 existing source/test hashes; its test excludes only that exact approved adapter and checks the adapter's complete expected content separately.

New implementation files:

- `mobile/src/features/agent/api.ts`: typed existing API transport, multipart media, record ID validation.
- `mobile/src/features/agent/types.ts`: request/response models.
- `mobile/src/features/agent/session.ts`: agent account/session versions, cancellation and mutation locks.
- `mobile/src/features/agent/hooks.ts`: focused/foreground query lifecycle, safe mutation feedback and scoped invalidation.
- `mobile/src/features/agent/options.ts`: existing property/status/amenity values.
- `mobile/src/features/agent/listing-form.ts`: validation and resumable listing/media save progress.
- `mobile/src/features/agent/presentation.ts`: accurate live counts, message-page merge and inventory matching.
- `mobile/src/features/agent/requirement-ranking.ts`: website requirement-ranking algorithm and contract types, ported without changing the website.
- `mobile/src/components/agent/AgentWorkspace.tsx`: guarded-route workspace navigation and dashboard.
- `mobile/src/components/agent/Listings.tsx`: own listings, advertisements and complete listing editor.
- `mobile/src/components/agent/Media.tsx`: existing Expo image picker, previews, image order/cover/removal controls.
- `mobile/src/components/agent/Messaging.tsx`: CRM, reviewed WhatsApp drafts, agent inbox and conversation history/replies.
- `mobile/src/components/agent/Tools.tsx`: agent profile, shared agency/team/gallery, client requirements/offers and private location tools.
- `mobile/src/components/agent/shared.tsx`: native presentation, query/feedback states and explicit external sharing/contact actions.
- `mobile/test/phase-4-agent.test.cjs`: focused Phase 4 source/transport/UI-model tests.
- `mobile/test/fixtures/phase-4-protected.json`: existing protected source/test baseline.
- `mobile/PHASE_4_AGENT_IMPLEMENTATION.md`: this report.

The new `mobile/PHASE_4_AGENT_AUDIT.md` was created in the preceding audit step. No dependencies, manifests or project configuration were changed.

## Dashboard and navigation

The existing protected `/agent` entry hosts dashboard, listings, create/edit, advertisements, leads, inbox/conversation, profile, agency, requirements and private-location views. Expo Router history/back remains in use; cold-entry Back falls back to the dashboard. Management/detail references require a valid object ID and the current session version. The existing root authentication, role and profile-completion guards are untouched: buyers/technicians cannot enter, incomplete agents use existing profile completion, admins stay web-only.

The dashboard independently queries identity, the complete own-listing collection, authoritative CRM totals, 1/7/30-day analytics and both supported activity feeds. It displays actual views, distinct reach, call clicks and WhatsApp clicks, daily rows and per-property performance. Reach uses the server totals rather than summing daily/per-property unique visitors. Live counts exclude archived, hidden, removed and unavailable listings. Each section has loading, empty, retry and cached-refresh-error behavior. Pull refresh uses actual fetching state. There are no revenue, payment, subscription, answered-call or fabricated notification metrics.

## Profile and agency

Agent profile fetches the authenticated user. Office address and optional photo are the only personal update fields sent. JPEG/PNG/WebP selection is limited to 10 MiB per file. The UI shows validation/server errors, waits for confirmation, re-fetches the profile and updates session identity synchronously only for the captured current agent. Personal name/email/phone and verification state remain read-only.

Agency management supports existing shared name/description/type/contact/office fields, logo/cover replacement, gallery selection/retention/removal, associated-agent removal with confirmation, and paginated public agency listings. Gallery retention uses the existing JSON-string field; membership removal preserves the user record and excludes oneself. Shared updates explain their agency-wide effects. A confirmed rename refreshes the current identity. Existing public logo/cover/gallery images and selected previews are shown.

## Listings, publication and media

Own-listing search, inventory/archive filters, property type/purpose filters and newest/oldest/price sorting operate on the complete unpaginated owner API response. Public detail and listing share use existing native property routing and the existing public marketplace origin. Private entrance tools stay separate. Manager editing fetches the owner endpoint rather than assuming ownership from a public result.

Create/edit covers required title, description, purpose, category, price, area/unit, city/locality, basic specification counts, utilities, furnishing and all approved room/outdoor/interior/community/nearby amenities. Editing preserves existing optional feature groups. Backend DTO limits remain authoritative; core required/numeric/count bounds are checked locally as well. Update omits `images` and creation-only submission mode.

Advertised creation uses the current direct-publication behavior. Inventory creation stays inventory-only. Advertising existing inventory preserves that endpoint's pending-review rule; the native implementation adds no mandatory review step to direct creation. Inventory-status changes, advertisement pause/end/resume and archive/restore call existing owner-checked endpoints. Archive is explicitly described as preserving the record/photos/conversations, ending advertising and revoking location shares; restore does not republish. Moderation notes and separate inventory/publication/ad/archive states are displayed.

Photos use the existing multipart upload mechanism, one image per request, at most ten per listing. Users can preview, move earlier, make cover and remove photos. Save retains the confirmed property ID and each successfully returned image URL, processes removals/uploads and finally orders saved URLs. A failed later photo step retries from confirmed progress instead of creating another listing. Duplicate images use existing backend checksum handling. Ambiguous initial creation failures require checking My Listings before another creation; confirmed 400/422 validation rejections permit correction. No private files are uploaded unless explicitly selected for that public listing/profile/agency purpose.

Relative image removal remains subject to the audited backend DTO/string-matching conflict: the UI reports the limitation and preserves the photo. URL normalization can also affect image-order operations if stored private-network absolute URLs differ from normalized response strings. Server failures remain visible; there is no speculative origin rewrite or storage change.

## Advertisements, leads and conversations

My Ads exposes own property advertisement status actions and 1/7/30-day performance. Sponsored promotion creation, pricing, scheduling, placement/settings and billing remain unavailable to agents because the actual manager is admin-only. Public promotions were not repurposed as campaign management.

CRM supports lead creation with supported contact, scalar budget, interest, notes/source and an optional property from the own collection; pipeline status changes and nonempty notes updates; local search/type/purpose/status filtering; call and editable WhatsApp draft handoffs; inventory matching; and linked conversation navigation. It preserves listing/conversation associations and does not expose selected-out buyer IDs or visitor hashes. Structured purpose/type/budget-range persistence, assignment, follow-up scheduling, deletion and clearing notes are unsupported by the current backend and are not invented.

The agent inbox uses agent-only endpoints, supported search and the server's 200-active-conversation limit. The badge means unread conversations, not unread messages. Selected conversation history pages with opaque server cursors, deduplicates IDs, preserves timestamp/ID order, shows outgoing/incoming sides and supports loading earlier messages. Reading re-fetches authoritative inbox/unread data. Replies retain failed drafts and idempotency keys; synchronous local/session mutation gates prevent rapid duplicate sends. Inbox/messages poll every four seconds and unread count every 15 seconds only while focused and foregrounded. Inaccessible/deleted records display errors without cached private content on 401/403/404.

## Additional audited tools

Verified-agent requirements use the stricter existing API guard. Published requirements and eligible own advertised properties are loaded independently, the website's ranking orders selection, pending offers are submitted once per agent/requirement, and own-offer history links accepted conversations. Other eligible inventory is retained; ranking does not invent eligibility. Refresh is ten seconds while active. Buyer identity/private moderation information is not reconstructed.

Private-location tools read/save the encrypted entrance via manager APIs, create a registered-buyer recipient-bound expiring link through an explicit share action, list share dates and revoke shares. Exact coordinates never enter public listing payloads. Token-bearing links are transient share arguments: no logging, persistence, query keys or analytics. Existing server expiry/availability/publication/recipient rules remain authoritative. No location-sharing configuration was changed.

## APIs used

All paths have the unchanged global `/api/v1` prefix. Detailed payload limits and response fields are in audit sections 4–11 and the typed transport. Implementation calls only:

| Area | Methods and paths; mutation payloads |
| --- | --- |
| Account | `GET /users/profile`; multipart `PATCH /users/agent/profile` with `agencyAddress`, optional `avatar` |
| Agency | `GET/PATCH /agencies/manage/profile` (supported text fields, optional `logo`, `cover`, `gallery`, JSON `galleryUrls`); `DELETE /agencies/manage/agents/:id`; `GET /properties?agencyName&page&limit=6&sortBy=newest` |
| Listing reads | `GET /properties/agent/my-listings`; `GET /properties/manage/:id` |
| Listing writes | `POST /properties` with validated listing fields and optional `submissionMode`; `PUT /properties/:id` with listing fields, without `images`/submission mode |
| Lifecycle | `PATCH /properties/:id/inventory-status` `{status}`; `POST /properties/:id/advertisement`; `DELETE /properties/:id` `{confirmation:'ARCHIVE PROPERTY'}`; `PATCH /properties/:id/archive` `{confirmation:'RESTORE PROPERTY'}` |
| Images | Multipart `POST /properties/:id/images` field `images`; `PUT /properties/:id/images/order` `{images}`; `DELETE /properties/:id/images` `{url}` |
| Ads/performance | `GET /properties/agent/my-ads`; `PUT /properties/advertisements/:id/status` `{status}`; `GET /properties/agent/analytics?days=1|7|30`; `GET /properties/agent/activity` |
| CRM | `GET/POST /crm/leads` (supported create fields); `PATCH /crm/leads/:id/status` `{status,notes?}`; `GET /crm/stats`; `GET /crm/activity` |
| Messaging | `GET /messages/agent/unread-count`; `GET /messages/agent/conversations?q`; `GET /messages/agent/conversations/:id`; `GET/POST /messages/agent/conversations/:id/messages` (read `limit=30,before`; write `{content,idempotencyKey}`) |
| Requirements | `GET /requirements/agent`, `/requirements/agent/properties`, `/requirements/agent/offers`; `POST /requirements/agent/:id/offers` `{propertyId,message}` |
| Location | `GET/PUT /properties/:id/private-location` (write `{latitude,longitude,address}`); `GET/POST /properties/:id/location-shares` (create `{recipientEmail}`); `DELETE /properties/:id/location-shares/:shareId` |

## Ownership, isolation and regression boundaries

Backend guards/services remain authoritative and unchanged. Agent private query keys include `private`, `agent`, account ID and session version. Account changes abort the prior controller; old completions cannot return private results, update a new account's cache/session, display success or navigate. Requests combine query and account cancellation. Existing SecureStore, bearer handling, 401 revalidation and logout private-cache cleanup are reused unchanged. No private drafts/files are persisted.

Mutations cancel/invalidate only affected agent query families and refresh public property/search data for listing changes. Unrelated buyer, Property Care and other private accounts are untouched. The backend CRM create-link ownership gap remains documented: the native picker limits selection to own listings but cannot replace missing service enforcement. No claim is made that frontend filtering fixes that server gap.

## Validation and remaining limits

Source-level checks:

- Focused `node --test mobile/test/phase-4-agent.test.cjs`: **31 passed, 0 failed**.
- Full `node --test mobile/test/*.test.cjs`: **242 passed, 0 failed**, including all 211 unchanged pre-Phase 4 tests.
- `npm.cmd run typecheck` in `mobile/`: **passed**.
- Protected integrity test: all 143 other existing source/test files retain their hashes; the approved entry matches its exact expected replacement.
- `git diff --check` and explicit whitespace inspection of changed/new Phase 4 files: passed.

Tests exercise transport contracts, dashboard independent errors/counts and query states, profile validation/failure/confirmed identity refresh, role exclusion, old-session cancellation, version changes, duplicate-action locks, listing validation/publication payloads, archive/status actions, sequential image failure/retry progress, ambiguous create handling, image URL limits, all amenity groups, agent-specific message search/cursors/idempotency and page ordering, CRM/offer payloads, agency pagination, recipient-bound location routes, requirement ranking and protected-file integrity. These are mocked source/transport/UI-model checks, not live backend or Android end-to-end tests.

No lint toolchain/script is installed. The user prohibits installing lint dependencies or changing configuration to run lint; lint success is not claimed. No build, emulator, physical-device verification, live integration mutation, deployment, Git staging or commit occurred. Native keyboard/layout/share/picker/back behavior still needs physical-device verification. No active server was stopped.

The audited unsupported capabilities remain unsupported: personal agent contact/password edits; sponsored campaign/payment administration; agent notifications/call logs; uncapped inbox/requirements pagination; structured CRM interest/range persistence; assignment/scheduling/general deletion; offer editing/withdrawal; clearing notes or separate logo/cover deletion. Native share sheets replace browser clipboard integrations without adding a clipboard dependency. They require explicit user completion; no external message is automatically sent.

Backend, website, database/schema/indexes, migrations, existing uploaded data, environment/secrets, dependencies and production configuration were untouched. Phase 5 was not started.
