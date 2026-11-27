# Phase 3E: Buyer requirements and received offers

Implemented and validated at source level with mocked API responses. No live server, database, emulator, physical device, APK build, or deployment was used.

## Exact file changes

Created:

- `src/features/buyer/requirements.ts`
- `src/features/buyer/requirements-api.ts`
- `src/features/buyer/requirements-queries.ts`
- `src/features/buyer/use-requirements-active.ts`
- `src/components/buyer/BuyerRequirements.tsx`
- `src/components/buyer/BuyerRequirementEditor.tsx`
- `test/phase-3e-buyer.test.cjs`
- `PHASE_3E_BUYER_REQUIREMENTS.md`

Modified:

- `src/components/buyer/BuyerDashboard.tsx`: added Requirements and Received offers entry points; removed Requirements from Coming soon.
- `src/app/buyer/index.tsx`: added dispatch for lists, requirement details, offer details, creation, and draft editing inside the existing protected buyer screen.
- `src/features/buyer/routes.ts`: added typed list destinations and session-bound detail/form links.
- `test/phase-3c-buyer.test.cjs` and `test/phase-3d-buyer.test.cjs`: one mock entry each for the newly imported requirements screen module; existing assertions are unchanged.

No protected Phase 0-2 files or integrity hashes changed. Other completed buyer features remain intact.

## Audited contracts

Sources: backend buyer-requirements controller, requirements service/module, create/update DTOs, requirement/offer schemas, property enums, buyer overview, buyer inquiry creation, existing role guards and global API configuration; website BuyerRequirementsManager, BuyerRequirementDetails and requirements types; mobile session, queries, client, navigation, UI components and tests. RequirementsModule is registered in the backend application. The concise contract map was reported before implementation.

All endpoints below use the existing `/api/v1` prefix, bearer authentication, buyer role guard and service ownership checks, with `{ success, statusCode, data }` response envelopes.

| Method | Relative endpoint | Body | Data |
| --- | --- | --- | --- |
| GET | `/requirements/buyer` | none | Requirement array with embedded offers and offerCount |
| POST | `/requirements/buyer` | Supported requirement criteria | Created draft requirement |
| GET | `/requirements/buyer/:id` | none | Owned requirement with embedded offers |
| PATCH | `/requirements/buyer/:id` | Supported criteria, with nullable optional fields | Updated draft requirement |
| DELETE | `/requirements/buyer/:id` | none | `{ id, deleted: true }` |
| POST | `/requirements/buyer/:id/publish` | none | Requirement |
| POST | `/requirements/buyer/:id/pause` | none | Requirement |
| POST | `/requirements/buyer/:id/close` | none | Requirement |
| POST | `/requirements/buyer/:id/offers/:offerId/accept` | none | Confirmed accepted offer with conversationId |
| POST | `/requirements/buyer/:id/offers/:offerId/reject` | none | Confirmed rejected offer |
| POST | `/buyer/inquiries` | `{ propertyId, message }` | Conversation plus firstMessage; used only for the website's legacy accepted-offer conversation fallback |

Before accept/reject, a fresh GET of the requirement verifies published status, offer membership and pending status. The backend still checks ownership and atomically checks offer status at mutation time; a race after that GET can return a conflict, which triggers authoritative revalidation.

There is no separate buyer offers or offer-detail endpoint. Received Offers flattens embedded offers while preserving requirement ordering and each requirement's offer ordering from the backend. It deduplicates by offer ID. Detail navigation fetches the owning requirement and selects the requested offer; mismatched relationships are rejected rather than attached to another requirement.

Requirement data includes id, title, description, purpose, propertyType, location, optional budget/area/room criteria, status, timestamps, optional moderationReason, and embedded offers. Mutation responses may omit offers. Offer data includes id, requirementId, message, status, createdAt, respondedAt, conversationId, populated agent and populated property. Missing/deleted property or agent references remain optional. Offer data has no separate offer amount, expiry or rejection-reason field. Property price is labelled Listing price, not an offer amount.

## Form fields and validation

The form follows website defaults: buy, House, Lahore and Marla. City is read-only, and the launch location requires city Lahore and area containing Bahria Town, matching the service. Fields map to title (1-120 characters), description (1-2000), purpose (`buy`/`rent`), the six existing property types, and `location: { city, area }` (up to 100 characters each).

Optional numeric criteria are minBudget/maxBudget (0-100,000,000,000), minArea/maxArea (0-1,000,000), bedrooms/bathrooms (integers 0-50). Both ranges enforce minimum <= maximum. Numeric strings in the editor become JSON numbers, including valid zero. Area units preserve Marla/Kanal/SqFt/SqYd values and are submitted with area ranges, matching the website. Bedrooms and bathrooms use the website's residential-type visibility; switching type preserves their current values as the website does.

Creation omits empty optional numeric fields. Editing sends explicit null for cleared optional numeric fields and areaUnit, as supported by the update DTO/service. Payloads are rebuilt from the allowlist, excluding IDs, status, role and unsupported criteria. Requirement purpose is never translated into listing Sale/Rent values.

The form is scrollable and keyboard-safe, provides field errors and saving state, blocks repeated submission, and retains the draft after failures. Refreshes do not overwrite local edits. A non-draft cannot be edited; if its status changes while the form is open, local edits remain visible and saving is disabled.

## Status transitions and consequential actions

- Requirements: draft, published, paused, closed, suspended.
- Publish: draft or paused -> published. Pause: published -> paused. Close: draft, published or paused -> closed; the backend rejects pending offers.
- Editing and deletion require draft status. Deletion additionally requires no offers. Suspended and closed requirements have no buyer mutation controls.
- Offers: pending, accepted, rejected. Accept/reject requires a published owned requirement and a pending offer belonging to it. No rejection reason is sent or required.
- Acceptance rechecks listing eligibility, marks only the selected offer accepted, creates/reuses a buyer conversation, copies a nonempty offer message into it as an agent message, and links conversationId. That message can trigger the existing buyer-message notification behavior. Other offers remain pending and the requirement remains published. No financial or contractual guarantee is inferred.
- The backend attempts to roll the offer status back if conversation setup/linking fails. Native revalidates after failures rather than assuming the operation was fully rolled back.

Native acceptance confirmation follows the accurate website detail text: other offers remain pending. The website list's conflicting claim that acceptance closes the requirement and rejects others is not reproduced. Close confirms its actual consequences. Rejection remains immediate as on the website. Draft deletion adds an explicit native destructive confirmation; cancellation sends nothing. Busy state and synchronous refs prevent repeated taps, and the query layer also gates concurrent changes across surfaces.

Only confirmed offer responses are reconciled into the cache. Failed requests never locally mark offers accepted/rejected. Both HTTP conflicts and fresh-read status changes show a clear message and refresh authoritative data. Accepted offers open Phase 3D conversations using the returned ID. For older accepted offers with a valid property but no conversationId, the exact website inquiry fallback message is used.

## Navigation, cache and account isolation

Both dashboard entry points preserve the existing layout and Phase 3B-D actions. Lists have loading, empty, error, retry and pull-to-refresh states. Requirement and offer detail screens handle missing offers, deleted references and inaccessible responses. Images use the existing RemoteImage component, with existing currency/area/time formatting and property-detail navigation. A complete marketplace card requires data not supplied here (such as listing publication status); the offer context card displays only actual supplied fields.

Private keys start with `['private', 'buyer', accountId, sessionVersion, 'requirements']`, followed by list or detail plus requirement ID. Received Offers and offer details reuse these same account-scoped responses rather than issuing duplicate requests or inventing endpoints. Lists and non-edit detail views poll every 10 seconds, matching the website, only while focused and foregrounded. Blur/background cancels scoped reads. Editing does not poll; reopening/resuming re-fetches the record without overwriting the draft.

After confirmed changes, stale list/detail reads are cancelled before response reconciliation; the affected list, requirement detail and buyer overview are invalidated. Acceptance and legacy conversation creation also invalidate the inbox. Closing re-fetches the owning requirement's offers because of the rejection side effect. Failed mutations also revalidate state. Unrelated buyer caches are left intact.

The existing buyerRequest wrapper aborts old-session requests and rejects late responses. Session checks guard UI completion and cache updates. Existing sign-out cleanup removes private queries. Nothing private is persisted by this phase. Routes validate IDs, reject arrays and mismatched supplied session versions, and remain inside the existing buyer role guard. Plain authenticated detail links use the current session, with backend ownership authoritative. SecureStore, authentication, 401 handling and authorization are unchanged.

## Limitations and source differences

- Requirements are limited to Bahria Town, Lahore; only drafts can be edited/deleted. There is no buyer reopen action for closed/suspended requirements, separate offers pagination/search API, offer amount, expiry date, or mandatory reason.
- The service supports null clearing, but its range validation merges changes with old values before applying unsets. Clearing a bound while moving the opposite bound past that old value can fail. The UI preserves the draft and reports the failure; clear/save the bound first, then change the opposite bound. No fake local clearing is used.
- The create endpoint has no idempotency contract. Rapid duplicate submissions and automatic retries are prevented; after a lost response, a deliberate later retry cannot be guaranteed to be deduplicated by the server.
- The conflicting website acceptance warning is replaced with the source-verified behavior. Its remaining requirement/offer workflows, including the accepted-offer conversation fallback, are represented.
- No protected file modification was required, and no backend defect was changed.

## Verification

- `node --test test/phase-3e-buyer.test.cjs` from mobile: **29 passed, 0 failed**.
- `node --test mobile/test/*.test.cjs` from the repository: **184 passed, 0 failed**, including existing protected-file integrity checks.
- `npm.cmd run typecheck` from mobile (`tsc --noEmit`): **passed**.
- Tests cover API shapes, validation, zero/null semantics, creation/editing/deletion/transitions, offer relationships/deduplication, loading/empty/error/retry, confirmations, failure retention, duplicate gates, fresh-status checks, server conflicts, response reconciliation, old-read cancellation, focus lifecycle, account switching and sign-out.
- Pre-edit snapshots confirm only the five intended existing mobile source/test files changed; 576 other snapshot files, including backend/website source and package/config files, remained unchanged.
- Exact diffs against saved pre-edit source and Git whitespace checks include changed untracked files. The mobile directory was already untracked at task start; nothing was staged.
- Lint did not run because ESLint/eslint-config-expo are absent. No lint packages or configuration were installed, as instructed.

No backend, website, database, environment, secret, production configuration or dependency changes. No build, physical-device test, deployment, Git staging/commit, or Phase 3F work occurred. Runtime Android behavior has not been physically verified.
