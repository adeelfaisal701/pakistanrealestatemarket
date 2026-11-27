# Phase 3F: Buyer real-estate notifications

Implemented and validated at source level with mocked requests. No live API/database, emulator, physical device, APK build or deployment was used.

## Exact file changes

Created:

- `src/features/buyer/notifications.ts`
- `src/features/buyer/notifications-api.ts`
- `src/features/buyer/notifications-queries.ts`
- `src/features/buyer/use-notifications-active.ts`
- `src/components/buyer/BuyerNotifications.tsx`
- `src/components/buyer/BuyerNotificationEntry.tsx`
- `test/phase-3f-buyer.test.cjs`
- `PHASE_3F_BUYER_NOTIFICATIONS.md`

Modified:

- `src/components/buyer/BuyerDashboard.tsx`: added the notification entry with its server unread count; removed Notifications from Coming soon. Existing six overview counts and all Phase 3B-E entries remain.
- `src/app/buyer/index.tsx`: dispatches the new screen inside the existing protected buyer area.
- `src/features/buyer/routes.ts`: adds the typed notifications view.
- `test/phase-3b-buyer.test.cjs`, `test/phase-3c-buyer.test.cjs`, `test/phase-3d-buyer.test.cjs`: mock entries for the newly imported screen/entry components. Existing assertions are unchanged.

No protected Phase 0-2 file or integrity hash required modification. No existing preference, authentication, conversation, requirement, property-detail or Property Care implementation changed.

## Backend and website audit

Reviewed the buyer controller/service/module and notification schema; property/search, CRM messaging and requirement-offer event generation; notification preferences; the separate general notification controller/service/schema; website BuyerNotifications and Property Care NotificationsPanel; mobile buyer routes, dashboard, queries, session wrapper, sign-out cleanup and destination screens.

Buyer endpoints are guarded by JWT and the buyer role. Service queries/mutations restrict records to the authenticated buyerId. The module is registered by the backend application. Existing `/api/v1` prefix and `{ success, statusCode, data }` envelopes are preserved.

| Method | Relative endpoint | Request | Data |
| --- | --- | --- | --- |
| GET | `/buyer/notifications` | `limit: 100` query parameter | `{ items, unreadCount, total }` |
| PATCH | `/buyer/notifications/:id/read` | Valid ObjectId; no body | `{ id, readAt }` |
| POST | `/buyer/notifications/read-all` | No body | `{ updated }` |

The backend defaults to 30 records and caps the requested limit at 100. It orders by occurredAt descending, then Mongo ID descending. It has no offset, cursor or load-more contract. Both total and unreadCount are separately counted over the complete buyer feed, not just the returned items. Read-all updates all unread records for that buyer, including records outside the displayed 100. Notifications are retained after reading; this buyer API exposes no deletion/archive action.

Items contain `id`, `type`, `title`, `message`, `readAt`, `createdAt` and optional `propertyId`, `conversationId`, `requirementId`, `offerId`. The serialized createdAt is the event's occurredAt. A null readAt means unread; a valid timestamp means read. There is no arbitrary link/target URL in this response contract, and schema savedSearchId is not serialized.

Verified types: saved_search_match, property_published, price_changed, availability_changed, conversation_message, requirement_offer. The native screen assigns labels/icons only to these types. Unknown types retain their actual content without a fabricated category or destination.

Property/search events and agent-message events honor the existing inApp preference when deciding whether to create a notification. The current requirement-offer generation path does not check that preference. Listing/reading existing notifications is not filtered by preferences. Phase 3B preference behavior, email preferences and all event generation rules remain unchanged.

## Screen, read state and counts

The native screen displays full supplied title/message text, event time through the existing messagingTime formatter, verified category, and explicit Read/Unread labels. Unread cards also use a heavier border, so color is not the only distinction. Missing/invalid dates and text fields are omitted, without inventing values. If both text fields are absent, an explicit content-unavailable UI message is shown. Missing/invalid readAt is labelled Read status unavailable and does not expose a single-read action.

Invalid notification IDs are omitted with a refresh notice; duplicates retain the first server occurrence and preserve ordering. Invalid feed counts fail the query rather than creating a count from visible records. A footer explains truncation when total exceeds displayed items. There is no pagination control.

Read operations are explicit, matching the website. Viewing content or opening a related item does not mark it read. Single-read updates use only the confirmed id/readAt response; no client timestamp is generated. Read-all returns only a modified count, so it re-fetches the feed without marking cached rows read or assigning zero locally. A modified count smaller than the last unread count is not treated as an error or proof that no unread records remain.

The UI and session-wide write gate prevent duplicate/concurrent single and bulk requests. Failed mutations leave existing read states and counts unchanged and show a safe error. Read-all has no confirmation dialog, matching the website. After confirmed writes, older feed/overview reads are cancelled and the feed plus buyer overview are invalidated. Overview newMatches counts a subset of unread real-estate notifications, so it also needs revalidation. Message unread state is separate and is not altered by marking a notification read.

The dashboard entry and screen share the same query. The dashboard label uses the backend global unreadCount, including zero, and hides the count when unavailable or errored. It never derives a count from the truncated dataset. If a post-write refresh fails, the screen retains last known data with an explicit stale-state warning and retry; bulk status/timestamps are not invented.

## Typed destinations

The centralized resolver accepts only verified type/reference combinations and validates every ObjectId. It never parses titles/messages for IDs, follows arbitrary URLs, or uses generic link/entity metadata.

| Notification type/reference | Native target |
| --- | --- |
| saved_search_match, property_published, price_changed, availability_changed + valid propertyId | Existing public property detail route |
| conversation_message + valid conversationId | Protected Phase 3D conversation, with originating buyerSession |
| requirement_offer + valid requirementId and offerId | Protected Phase 3E offer detail, with originating buyerSession |
| requirement_offer + valid requirementId, without a valid offerId | Protected Phase 3E requirement detail |
| Offer ID alone, unknown type, or missing/malformed required references | Content remains visible with no related-item action |

The native implementation follows the requested entity-specific destinations. The website's generic resolver prioritizes propertyId before conversationId, causing agent-message notifications containing both to link to a property; native opens the conversation. The website opens requirement detail for offer notifications; native can select the actual offer because both IDs are supplied. These are deliberate destination refinements requested by Phase 3F, not new backend APIs.

Existing property/conversation/requirement/offer screens handle unavailable/deleted targets and backend ownership failures. No new role routes are introduced. Related-item presses check that the originating session is still current before navigation. Notification content is not placed in route parameters.

## Refresh, cache and account isolation

The website fetches on entry, supports retry and re-fetches after bulk reading; it does not poll. Native fetches on entry/focus and foreground resume, supports pull-to-refresh/retry, and re-fetches after confirmed read changes. There is no polling, push permission prompt, WebSocket, delivery infrastructure or real-time claim. Existing TanStack request deduplication and fetch guards prevent overlapping refreshes. Blur/background cancels scoped reads; authorized writes may finish, guarded by session checks.

Keys are `['private', 'buyer', accountId, sessionVersion, 'real-estate-notifications', 100]`. They differ from Phase 3B notification-preference keys and all Property Care keys. Feed data is kept only in the existing in-memory query cache. buyerRequest aborts old-session requests and rejects late responses. Cache reconciliation and UI completion both check the originating session. Existing sign-out cleanup removes private queries. SecureStore, authentication and 401 re-verification remain unchanged.

Property Care's website panel uses `/notifications` with the separate UserNotification model and userId ownership, and the current native Care area remains its existing placeholder. This phase uses only `/buyer/notifications...` with BuyerNotification/buyerId. No Property Care, technician, admin or agent feed is queried or merged.

## Verification and limitations

- `node --test test/phase-3f-buyer.test.cjs` from mobile: **27 passed, 0 failed**.
- `node --test mobile/test/*.test.cjs` from the repository: **211 passed, 0 failed**, including existing protected-file integrity tests.
- `npm.cmd run typecheck` from mobile (`tsc --noEmit`): **passed**.
- Focused tests cover response normalization/order/deduplication, malformed fields/counts, exact endpoints and body-less writes, single/bulk success/failure, partial modified counts, no inferred read timestamps/counts, destination validation, explicit-read navigation, dashboard count behavior, lifecycle cancellation, account-switch races, sign-out and role exclusion.
- Pre-edit SHA-256 snapshots show exactly the six intended existing source/test files changed; 582 other snapshot files, including backend/website source, manifests and configuration, remained unchanged. Exact pre-edit diffs were reviewed. Git and per-file untracked whitespace checks were run; the mobile directory was already untracked at task start.
- Lint did not run: ESLint/eslint-config-expo are absent. No lint tools or configuration were installed.

Backend limitations remain: only the latest 100 records are accessible through this fixed-list API; no separate unread-only/count endpoint, notification-detail endpoint, pagination, delete/archive or mark-unread operation exists here. Standalone requirement notification types are not defined; requirement navigation uses the verified requirement_offer relationship. An offer without its owning requirement ID cannot be deep-linked. References may point to entities later removed or made inaccessible. None of these limitations is bypassed with invented data or APIs.

No backend, website, database, environment, secrets, production configuration or dependencies changed. No build, physical-device test, deployment, staging, commit or Phase 3G work occurred. Runtime Android behavior has not been physically verified.
