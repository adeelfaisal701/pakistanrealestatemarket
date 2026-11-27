# Phase 3D: Buyer inquiries and messaging

Implemented for the authenticated buyer area. Validation is source-level and uses mocked network responses; no live server, database, emulator, physical device, APK build, or deployment was used.

## Files

Created:

- `src/components/buyer/BuyerInquiries.tsx`
- `src/components/buyer/BuyerConversation.tsx`
- `src/features/buyer/messaging.ts`
- `src/features/buyer/messaging-api.ts`
- `src/features/buyer/messaging-queries.ts`
- `src/features/buyer/use-messaging-active.ts`
- `test/phase-3d-buyer.test.cjs`
- `PHASE_3D_BUYER_MESSAGING.md`

Modified:

- `src/components/buyer/BuyerDashboard.tsx`: Inquiries and Inbox buttons; removed Inquiries from Coming soon.
- `src/app/buyer/index.tsx`: dispatches the new views inside the existing protected buyer screen.
- `src/features/buyer/routes.ts`: typed inbox/inquiries views and session-bound conversation links.
- `test/phase-3c-buyer.test.cjs`: mocks the two new messaging component imports in existing route tests; all existing assertions remain.

No Phase 0-2 source, existing integrity hashes, visitor-chat files, authentication/session implementation, package manifest, lockfile, or project configuration changed during Phase 3D.

## Source audit and API contracts

Audited `backend/src/main.ts`, buyer controller/service/module, CRM messaging controller/service, message DTO and conversation/message schemas, JWT/role guards and JWT strategy, and `frontend/src/components/buyer/BuyerInquiries.tsx`. The buyer module is registered by the backend application. All paths below use the existing `/api/v1` base prefix, Axios bearer authentication, and response envelope `{ success, statusCode, data }`.

| Method | Relative endpoint | Request | Data returned |
| --- | --- | --- | --- |
| GET | `/buyer/inquiries` | No query parameters | Conversation array |
| GET | `/buyer/conversations/:id` | ObjectId conversation ID | One conversation |
| GET | `/buyer/conversations/:id/messages` | `limit: 30`, optional server `before` cursor | `{ messages, hasMore, nextBefore }` |
| POST | `/buyer/conversations/:id/messages` | `{ content, idempotencyKey }` | Confirmed message |

The backend's inquiry list is its buyer conversation list, filtered by authenticated `buyerId`, ordered by `lastMessageAt` descending, capped at 200. There is no separate inbox endpoint or list pagination. Inquiry `id` is the conversation ID; there is no speculative inquiry-to-conversation lookup. Both native entry points share that query and open the same conversation screen.

Conversation serialization supplies `id`, `propertyId`, `status`, `latestMessagePreview`, `latestMessageSender`, `lastMessageAt`, `unreadMessages`, `createdAt`, and optional populated `property`. Property context includes `id`, `title`, `images`, `location`, `price`, `purpose`, `propertyType`, `areaSize`, `areaUnit`, and `availability`. The native view uses title, location, price, preview, status, time, and supplied unread counts. Missing optional fields are omitted, without fabricated counts or status. Property navigation requires a valid property ID.

Message serialization supplies `id`, `conversationId`, `senderType`, `content`, `createdAt`, `readAt`, and `deliveryStatus: 'sent'`. It does not expose `senderId`. The API adapter rejects mismatched conversation IDs, malformed message pages, invalid dates/cursors, and invalid response IDs. It retains only the typed data needed by these screens.

## Screens, sending, and read state

Inquiries and Inbox provide loading, empty, error, retry, pull-to-refresh, conversation navigation, and optional property navigation. The conversation screen fetches details and messages separately, supports older pages, keyboard-safe composition, Android stack back navigation, explicit refresh, and pull-to-refresh. A 403/404 message response or failed detail request displays the recoverable error screen instead of continuing to show cached messages.

Messages are deduplicated by server ID and ordered by `createdAt`, then ID for ties, matching backend ordering. The inverted native list receives descending data so the latest message sits at the bottom. Buyer messages align right only when `senderType === 'buyer'`; agent messages align left. A visitor-typed message would also align left, rather than being asserted to belong to the buyer. No visitor session or visitor API is read or merged.

The composer trims content, rejects whitespace-only content, and enforces the existing 2,000-character limit. It uses the existing UUID-v4 helper for the required idempotency key. A ref blocks rapid taps immediately; a session/conversation write gate also blocks concurrent submissions from multiple surfaces. The input is disabled while sending. Only confirmed success clears the draft. Failure preserves it; retrying identical content reuses the same key. Changed content gets a new key. Confirmed messages are merged into cached pages by ID, followed by server revalidation; rejected requests add no successful message. There are no optimistic delivery or read indicators.

There is no separate buyer mark-read endpoint. GET messages checks buyer ownership, marks all unread agent messages in the conversation read, and resets `unreadForVisitor` before returning. After a confirmed messages query, the native screen invalidates the inquiry list and dashboard overview, which re-fetch actual unread counts when active. It does not synthesize zeros or read timestamps. The returned page can contain pre-update `readAt` values because the backend reads the page before applying read updates; these values are not displayed as receipts.

## Refresh, cache, and session safety

The website polls the inquiry list every 5 seconds and loads messages on selection, explicit message refresh logic after sending, and older-page requests. Native Inquiries/Inbox use the same 5-second interval only while focused and foregrounded. There is no automatic message polling: messages and details re-fetch on opening/resuming, manual refresh, and confirmed sending. There is no real-time delivery claim. Native provides an explicit Refresh messages button in addition to pull-to-refresh.

Message history uses TanStack infinite queries with the backend's `timestamp|ObjectId` cursor. Refresh revalidates loaded pages using the query library's sequential cursor handling. Fetch guards and `cancelRefetch: false` avoid duplicate manual requests. Focus loss/backgrounding cancels the screen's scoped reads; session changes abort private requests through the existing buyer request wrapper.

Keys start with `['private', 'buyer', accountId, sessionVersion, 'messaging']`. Detail and message keys also include the conversation ID. A successful send cancels older message reads, reconciles the confirmed message, and invalidates that conversation, inquiry list, and overview. Session checks prevent late old-account results or send completion from updating the active account's UI/cache. Existing sign-out cleanup removes private queries. No message persistence is introduced.

Conversation navigation carries only the conversation ID and session version. IDs, array-valued parameters, and supplied session markers are validated. A plain authenticated deep link may use the current buyer session; backend ownership remains authoritative. Existing root buyer-role protection, account checks, SecureStore, 401 re-verification, and backend guards remain intact.

## Existing limitations and deliberate differences from the website

- The website sends `q` from its search box, but the current buyer controller/service do not read or implement it. Native omits that ineffective search and sends no speculative parameters.
- The buyer serializer does not supply an agent name or agency. Native uses the role label Property agent instead of inventing an identity.
- Neither inbox pagination beyond the latest 200 conversations nor push/WebSocket updates are supported by this implementation/backend contract.
- Missing property context in a valid response is handled with Property unavailable and a valid-ID-only link. The current backend serializer may itself fail on a deleted populated property (`null`); native shows a retryable error if that happens. Backend changes were outside scope.
- Conversation status is displayed only when supplied. The current send service does not reject closed status; native does not invent an additional status-based sending restriction.
- The website groups visitor and buyer sender types visually. Native uses the actual buyer sender type to avoid claiming unrelated visitor content as the signed-in buyer's own.
- This phase continues existing account conversations. It does not add inquiry creation to the existing public property contact flow or migrate visitor conversations into an account.

## Validation

Focused tests cover API shapes/methods, missing references, navigation, loading/empty/error/retry, unread-field handling, pagination and ordering, sender distinction, message validation, confirmed-send reconciliation, failed-draft preservation, retry idempotency, duplicate submissions, read-side invalidation, focused/foreground request lifecycle, account-switch cancellation, sign-out cleanup, and protected entry points.

- `node --test test/phase-3d-buyer.test.cjs` from `mobile/`: 19 passed, 0 failed.
- `node --test mobile/test/*.test.cjs` from the repository: 155 passed, 0 failed, including protected-file integrity tests.
- `npm.cmd run typecheck` from `mobile/`: passed (`tsc --noEmit`).
- Existing protected-file integrity tests run as part of the full suite, without changing their expected hashes.
- Git whitespace checks include the changed untracked files, because `mobile/` was already untracked at the start. A pre-edit SHA-256 snapshot verifies the exact changed existing files and preservation of backend/website source.
- Lint did not run: ESLint and eslint-config-expo are absent. No linting packages or configuration were installed, as instructed.

No backend, website, database, environment, secrets, production configuration, or dependency changes. No build, physical-device test, deployment, staging, commit, or Phase 3E work occurred.
