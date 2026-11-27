# Phase 5 implementation report

Source-level implementation, 2026-11-19. Specification: `PHASE_5_PROPERTY_CARE_AUDIT.md` and the user's Phase 5 implementation attachment. Customer and technician workspaces are connected through the two separately approved entry replacements. Final regression sign-off is pending separate approval to update two entries in the protected Phase 4 integrity fixture; application/test code is not being changed to suppress that failure.

## Files and approvals

Existing source files modified, exactly as separately approved:

- `mobile/src/app/care/index.tsx`: import/render `CareWorkspace` instead of `RolePlaceholder`.
- `mobile/src/app/technician/index.tsx`: import/render `TechnicianWorkspace` instead of `RolePlaceholder`.

New files:

- `mobile/src/features/property-care/api.ts`
- `mobile/src/features/property-care/types.ts`
- `mobile/src/features/property-care/session.ts`
- `mobile/src/features/property-care/hooks.ts`
- `mobile/src/features/property-care/private-image.ts`
- `mobile/src/features/property-care/validation.ts`
- `mobile/src/components/property-care/CareWorkspace.tsx`
- `mobile/src/components/property-care/RequestEditor.tsx`
- `mobile/src/components/property-care/RequestDetail.tsx`
- `mobile/src/components/property-care/CareNotifications.tsx`
- `mobile/src/components/property-care/PhotoUpload.tsx`
- `mobile/src/components/property-care/PrivateMaintenanceImage.tsx`
- `mobile/src/components/property-care/UI.tsx`
- `mobile/src/components/technician/TechnicianWorkspace.tsx`
- `mobile/test/phase-5-care.test.cjs`
- `mobile/PHASE_5_PROPERTY_CARE_IMPLEMENTATION.md`

No existing test source was modified. `mobile/test/fixtures/phase-4-protected.json` currently retains its original contents. A premature two-hash edit was immediately reversed before further work; its separate approval remains pending. The requested final fixture update would replace only the care/index and technician/index expected hashes with the hashes of the approved new complete entry contents. Phase 5 tests independently assert those complete contents. All other fixture entries and test assertions would stay unchanged.

## Customer experience

The existing buyer-only `/care` route hosts services, request creation, paginated requests/history, request detail, quotations, payment records, Passport/service history, complaints and generic notifications through validated view parameters. Server categories provide service descriptions. Form values preserve the verified category/property enums, title/description/address limits, date/time preferences and optional account contact overrides. Instructions are appended to description within its combined limit. No new fields or category pricing are sent.

Request creation is JSON. After confirmation, the new request opens for private problem-photo upload. Its confirmed ID is retained so revisiting the editor does not create another request. Ambiguous failures require checking the request list before another creation; confirmed 400/422 validation failures allow correction. Photo operations never re-run request creation. This adapts the website's create-then-upload sequence by selecting problem photos in the confirmed detail screen.

Detail shows the server's permitted address/contact, technician name/phone when returned, preferred/scheduled visits, status/timeline, private photos, quotation breakdown/version/status, recorded payments and derived approved-total balance, noninternal work notes, completion report, feedback and complaints. All actions use backend flags: cancellation, quote approve/reject, customer completion confirmation, one-time feedback and complaint creation. Confirmation text distinguishes consequential actions. Drafts survive errors, including stale-state conflicts; authoritative queries refresh after failures.

Records views page the owning request collection and fetch details for the visible page. They are request-based views, not invented account-wide aggregate endpoints. Passport uses completed requests/service history; no independent passport record or document is created. No checkout/payment processing is present: displayed balances are arithmetic over the returned approved quotation and recorded payment amounts.

## Technician experience and assignment integration

The existing technician-only `/technician` route first reads `/maintenance/technician/profile`; jobs/private views require a successful active-profile response. Native code does not assume a role flag proves operational activation. Profile is read-only.

Jobs use server pagination and authoritative bucket counts. The UI explicitly explains that the completed bucket includes awaiting customer confirmation and disputed work. Lists/detail reflect website-created assignments and scheduled visits; no assignment/admin actions are present. Reassignment/history responses replace rich cached detail with the redacted server representation. Past-assignee views do not display private fields or mutation controls.

Accept/reject, on-the-way/start-work, notes, before/after uploads and work submission use the exact technician APIs and server action flags. Rejection validates its required reason. Completion checks all supplied checklist items and an after-work photo, then posts a report to `complete`. It never writes final `completed` state. Customer confirmation remains a separate customer action. The UI explains the server requires an after photo; before photos remain supported without introducing a mandatory before-photo rule.

## Contracts used

Every path below uses the existing global `/api/v1` base, Axios bearer client and envelope conventions. Detailed DTO limits and actor/state contracts remain in the audit; the new types mirror existing website customer/technician response models and contain no native admin model.

| Operation | Exact method/path and input |
| --- | --- |
| Categories | `GET /maintenance/categories` |
| Create | `POST /maintenance/requests`: title, description, category, propertyType, address `{line,area,city}`, optional preferredVisitDate/preferredTimeSlot/contactName/contactPhone |
| Own requests | `GET /maintenance/requests`: scope all/active/completed/cancelled, page, limit 20 |
| Own detail | `GET /maintenance/requests/:id` |
| Problem photos | Multipart `POST /maintenance/requests/:id/images`, field images; one to six files per operation, eight total |
| Cancel | `POST /maintenance/requests/:id/cancel`, `{reason?}` |
| Quotation response | `POST /maintenance/requests/:id/quotation/respond`, `{decision:'approve'|'reject',note?}` |
| Confirm completion | `POST /maintenance/requests/:id/confirm-completion`, no body |
| Feedback | `POST /maintenance/requests/:id/feedback`, `{rating,comment?}` |
| Complaint | `POST /maintenance/requests/:id/complaints`, `{subject,description}` |
| Technician profile | `GET /maintenance/technician/profile` |
| Jobs | `GET /maintenance/technician/jobs`, bucket new/accepted/in_progress/completed/rejected/all, page, limit 20 |
| Job detail | `GET /maintenance/technician/jobs/:id` |
| Accept/reject | `POST /maintenance/technician/jobs/:id/accept` no body; `POST .../reject` `{reason}` |
| Progress | `POST /maintenance/technician/jobs/:id/status`, `{status:'on_the_way'|'in_progress'}` |
| Work notes | `POST /maintenance/technician/jobs/:id/notes`, `{note}` |
| Work photos | Multipart `POST /maintenance/technician/jobs/:id/photos?kind=before|after`, field images; six per operation, twelve each kind |
| Work submission | `POST /maintenance/technician/jobs/:id/complete`, `{checklist:[{label,done}],summary?}` |
| Private photo bytes | `GET /maintenance/requests/:id/images/:imageId`, authenticated arraybuffer request with no-store directive |
| Generic notifications | `GET /notifications?limit=100`; `PATCH /notifications/:id/read` no body; `POST /notifications/read-all` no body |

## State and ownership preservation

Customer cancellation is offered only by the backend's canCancel flag (pending through allowed pre-journey states). Quotation decisions require canRespondToQuotation; they change quotation state, not job completion. Technician progression is accepted → on_the_way → in_progress; sent/rejected quotations suppress start-work through server flags. Completion report submission is in_progress → awaiting_customer_confirmation. Customer confirmation is awaiting_customer_confirmation → completed; complaints from awaiting-confirmation/completed enter disputed through the existing service. Feedback is completed-only and once per request. Native code provides no admin exception transitions or arbitrary status picker.

All private request keys contain role, account identity and a monotonically changing session version. Account switch/sign-out aborts captured requests; even a transport ignoring abort cannot return a result to the new session. UI mutation locks are synchronous and account-scoped; consequential writes are not automatically retried. Confirmed server detail replaces cached detail before refetch, including removal of private fields on rejection/reassignment. 409s preserve drafts and re-fetch state. Existing SecureStore, 401 behavior, root guards and logout cleanup remain unchanged.

## Private photos

Photos use the existing authenticated Axios client with the full API base, not public property-image URL resolution or a token in a URL. Only validated request/image IDs construct the endpoint. The loader requests bytes, validates image content type and size, and converts them into a memory data URI. React Native Image receives that data URI rather than an unauthenticated network URL. No private photos are written to shared storage or an app filesystem cache.

Query keys include account/session/request/image IDs; photo retention is zero after unmount. Blur/background cancels private queries and removes photo data; the image component returns no image when inactive or when the session is no longer current. Unmount also cancels/removes the photo query. Errors/expired access/404s do not show stale bytes and provide retry. Account change remounts the workspace and suppresses old-session completions. Server photo permissions, private storage and EXIF stripping are unchanged. Native decoder/HTTP memory behavior still requires Android verification; no physical-device guarantee is claimed.

Photo picker validation uses existing Expo ImagePicker: JPEG/PNG/WebP, nonempty known file size up to 10 MiB, and bounded selection/batch limits. Failed uploads refresh the detail for reconciliation. Because the backend has no upload checksum/idempotency contract, the UI explicitly asks users to inspect photos before an explicit retry; it does not silently replay a potentially successful upload. General document/video attachments, image deletion/reordering and public sharing are unsupported.

## Notifications and navigation

Customer and technician notifications use the generic `/notifications` feed, independently of Phase 3F `/buyer/notifications`. Global total/unreadCount are displayed from the server even when only 100 records are returned. Single/all reads wait for confirmation and refresh data. Mark-all confirmation explains that it affects the entire generic account feed. Known maintenance legacy links map only to a validated request/job ID for the current role. External/admin/other-role or malformed links do not become native private destinations.

Expo Router view navigation stays within the existing guarded role routes, validates IDs/session references, and preserves history with a cold-entry dashboard fallback. No protected root layout or authentication changes were made. Current customer/technician business queries refresh on foreground focus and poll every 15 seconds while active to reflect admin-created changes.

## Validation and pending approval

- `node --test mobile/test/phase-5-care.test.cjs`: **28 passed, 0 failed**.
- `npm.cmd run typecheck` in mobile: **passed**.
- Full `node --test mobile/test/*.test.cjs`: **269 passed, 1 failed, 270 total**. The sole failure is the unchanged Phase 4 protected-file hash assertion for the approved Care entry replacement. It stops at Care before reaching the also-approved technician entry. No application regression test failed.
- Direct fixture comparison: only the two separately approved role-entry sources differ among its protected source/test records (excluding the Phase 4 agent entry already handled by its own exact-content assertion). Both approved Phase 5 entries have new full-content tests.
- `git diff --check` passed. Explicit new/changed-file whitespace check was run, including untracked files.

Focused tests exercise request validation, role/scoped pagination, real Axios bearer attachment for private images, memory encoding/access failures, private-photo lifecycle, upload validation/failure propagation, server-flag-driven cancellation and quotation actions, assigned-job isolation, accept/reject/progress, work-note and complaint payloads, checklist/after-photo submission, separate customer confirmation/feedback, balances, generic notifications/link restrictions, duplicate-action locks, account change/sign-out and confirmed redaction/stale completion suppression. They are source/transport/UI-model tests with mocks; live backend integration and Android end-to-end behavior were not tested.

Pending separate approval: change only two SHA-256 values in `mobile/test/fixtures/phase-4-protected.json` so its existing assertions check the approved new Care/technician entry contents. The fixture currently retains the old values, so the full-suite failure is expected. Existing test source/assertions are unchanged; this report does not claim a green full regression suite.

## Limits and exclusions

No new admin, dispatch, quotation-preparation or payment-recording UI/API; those remain website operations. No checkout, category CRUD, technician self-edit/registration, customer rescheduling/general edit/delete, photo removal/order, generic attachments, push setup or uncapped generic notification history. No invented CMS/Passport API or global statistics derived from one page. Service categories are available within customer Care; the public marketing/editorial service pages and existing buyer-dashboard future label/public marketplace handoff were not changed because their protected entry changes were not approved. Existing Care sign-in and role-home routing reaches the implemented workspace.

Only the two approved existing source entries changed. Backend, website, database/schema/indexes, uploaded data, environment/secrets, manifests/dependencies, production configuration and existing authentication/authorization code were untouched. No lint toolchain was installed; no lint success is claimed. No APK/build, emulator/physical-device test, deployment, staging, commit, test-account creation, migration/seeder/reset or server stop occurred. Phase 6 was not started.
