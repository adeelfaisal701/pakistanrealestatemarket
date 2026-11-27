# Phase 5 — Property Care and Technician read-only audit

Date: 2026-11-19. Source inspection only; no implementation, live API writes or operational actions. The sole authorized file created is this report. Current Git status before audit: `?? mobile/` (pre-existing mobile work is untracked).

## Evidence and architecture

Source of truth: `backend/src/modules/maintenance/{customer-maintenance.controller.ts,technician-jobs.controller.ts,admin-maintenance.controller.ts,maintenance.service.ts,technician-management.service.ts,maintenance.constants.ts,maintenance-image-storage.service.ts,active-technician.guard.ts,dto/maintenance.dto.ts,schemas/maintenance-request.schema.ts,schemas/technician-profile.schema.ts}`, notification controller/service, frontend routes and components named below, mobile authentication/role routing and existing feature modules. Existing `backend/test/maintenance.spec.ts` supplies a future regression reference; it was not executed during this audit.

`MaintenanceModule` registers customer, technician and admin controllers and notification/database providers. All API paths in this report are relative to global `/api/v1`. Existing response envelopes and global DTO validation/error handling apply; do not replace them with a mobile-specific contract. Customer accounts are backend `buyer`, not a new customer role. Technician is an existing backend role. JWT account checks and backend services remain authoritative. Admin is website-only for native scope.

## Website inventory and access

| Routes | Access and existing features | Backend support / native state |
| --- | --- | --- |
| `/maintenance`, `/maintenance/services/[slug]` | Public service landing/details, descriptions, request CTA/category preselection | Public category API plus website editorial catalogue; native landing/catalogue missing |
| `/property-care`, `/property-care/login`, `/property-care/register` | Role-aware entry, customer/technician login, buyer registration; admin directed to secure portal | Existing auth endpoints; mobile Care login/registration and role homes already exist |
| `/care` | Buyer workspace/dashboard, recent requests and derived summaries | Supported list/detail data; dashboard aggregates have bounds; native placeholder |
| `/care/new` | Category, title/description, property type/address, preferred date/time, contact overrides, instructions and problem photos; success/reference and tracking | Create then separate image upload; native form missing |
| `/care/requests`, `/care/requests/[id]`, `/care/history` | Own requests/history, progress/timeline, schedule, permitted technician contact, photos/work notes, quote approval/rejection, cancellation, completion confirmation, rating and complaints | Supported owner APIs; native missing |
| `/care/quotations`, `/care/payments`, `/care/passport`, `/care/complaints` | Derived quote/payment/history/passport/complaint views; actions link to owning request | Partial aggregate support through bounded list/detail fetches; no dedicated passport/payment-processing API; native missing |
| `/care/notifications` | Generic account notification list and read actions | Supported `/notifications`, separate from buyer real-estate notifications; native missing |
| `/technician`, `/technician/jobs`, `/technician/jobs/[id]`, `/technician/history` | Active technician dashboard, job buckets/counts, current/past assignment context, accept/reject, journey/start, notes/photos, completion report | Supported technician APIs; native console placeholder |
| `/technician/updates`, `/technician/profile` | Generic notifications; own operational profile and completed-job context | Read profile and notifications supported; no technician self-edit/availability-write endpoint |
| `/care-ops`, `/care-ops/requests`, `/care-ops/requests/[id]`, `/care-ops/dispatch` | Admin overview, filters, details, review, eligible technician selection, dispatch/reassignment, status exceptions, internal notes | Supported admin APIs; remain website-only |
| `/care-ops/technicians`, `/care-ops/technicians/[id]` | Admin technician provisioning/edit/activation and operational profile | Supported admin APIs; no public self-registration for technicians |
| `/care-ops/quotations`, `/care-ops/payments`, `/care-ops/complaints`, `/care-ops/reports`, `/care-ops/categories` | Quote/payment records, complaint resolution, derived reporting and category presentation | Existing operations and derived views; no category CRUD or payment gateway found; remain website-only |
| `/buyer/maintenance`, `/buyer/maintenance/new`, `/buyer/maintenance/[id]` | Legacy customer routes redirect into independent Care workspace | Treat legacy links as aliases after validation, not a second data model |
| `/admin/maintenance` and request/technician subroutes | Existing admin maintenance surfaces | Website admin guards and existing APIs |
| `/property-care-preview/[[...slug]]` | Preview shells install mocked API adapter | Presentation preview, not production API evidence |

Sources: `frontend/src/components/maintenance/customer/*`, `components/maintenance/Maintenance{LandingPage,Hero,Shared}.tsx`, `components/care/*`, `components/care-ops/*`, `components/technician/*`, `components/admin/maintenance/*`, `components/property-care/*`, `frontend/src/lib/{care-data,maintenance,property-care-services,property-care-auth}.ts` and the corresponding App Router pages/layouts. `CareAccessGate` verifies buyer through `/users/profile`; `TechnicianShell` additionally loads the active technician profile; `OpsShell` is wrapped in `AdminAccessGuard`.

Services are `plumbing` (leaks/blockages/taps/geysers/water lines), `electrical` (wiring/sockets/breakers/lights/fans), `ac_repair` (service/refill/install/repair), `general_handyman` (fixtures/fittings/mounting/small repairs), `painting`, `carpentry`, `water_tank_cleaning`. Descriptions and slug/editorial content live in the website catalogue; request eligibility comes from backend category keys. No category price or service guarantee should be invented.

## Customer API and validation contracts

| Method/path | Payload/query | Result and restrictions |
| --- | --- | --- |
| `GET /maintenance/categories` | None, public | Array `{key,label,description}` |
| `POST /maintenance/requests` | Create DTO below | Customer detail with allocated ID/reference, status `pending`, initial timeline; authenticated buyer only; mutation rate limit |
| `GET /maintenance/requests` | `page` default 1, `limit` default 20/max 50, `scope=all|active|completed|cancelled` | `{items,total,page,limit,totalPages}`, newest createdAt/ID first; caller-owned records only; active excludes completed/cancelled, so includes disputed |
| `GET /maintenance/requests/:id` | Mongo ID | Own customer detail; other owner's ID returns 404 |
| `POST /maintenance/requests/:id/images` | Multipart `images`, max 6 files/request | Updated customer detail; only pending/under_review, maximum 8 problem images total |
| `GET /maintenance/requests/:id/images/:imageId` | Authenticated image request | Bytes, content type/length, `Cache-Control: private, no-store`, nosniff; permitted owner/current technician/admin only |
| `POST /maintenance/requests/:id/cancel` | `{reason?}` max 1000 | Updated detail; only customer-cancellable states below; withdraws assignment |
| `POST /maintenance/requests/:id/quotation/respond` | `{decision:'approve'|'reject',note?}` note max 1000 | Only quotation status sent, request not cancelled/completed; changes quotation, not job status |
| `POST /maintenance/requests/:id/confirm-completion` | No body | Awaiting customer confirmation → completed; assignment completed |
| `POST /maintenance/requests/:id/feedback` | `{rating,comment?}` integer rating 1–5; comment max 1500 | Completed only, once; duplicate feedback 409 |
| `POST /maintenance/requests/:id/complaints` | `{subject,description}` trimmed lengths 3–160 and 10–2000 | Not cancelled, maximum five complaints; open complaint; awaiting-confirmation/completed becomes disputed, other eligible states retain job status |

Create DTO: trimmed `title` length 5–120, `description` 15–3000; `category` from seven keys; `propertyType=house|apartment|portion|office|shop|plot|other`; nested `address={line,area,city}` required/nonempty, respective limits 300/100/100. Optional ISO `preferredVisitDate`, `preferredTimeSlot=morning|afternoon|evening|anytime` (default anytime), trimmed `contactName` max 100, `contactPhone` 10–15 digits with optional leading `+` after whitespace/hyphen removal. Contact defaults to authenticated buyer details; service requires a valid resulting phone. Service date tolerance is now minus one day through plus 90 days, rather than an arbitrary native scheduling rule.

The website appends optional additional instructions to description; there is no independent DTO instructions field, and combined description remains at most 3000 characters. Creation is JSON followed by multipart photo upload; a photo failure must preserve the created ID/reference and permit tracking/retry rather than repeat creation.

Customer detail contains list context plus description/address/contact, permitted problem/before/after image descriptors, post-acceptance technician name/phone or null, technicianPending flag, non-draft quotation breakdown/version/status, payment status and limited payment records, noninternal work notes/timeline, completion checklist/summary, feedback, complaints, cancellation/completion data and server `actions` flags. Do not infer hidden technician identity from an assignment notification.

## Technician API and validation contracts

All `/maintenance/technician` routes require JWT, technician role and `ActiveTechnicianGuard`. It requires an active technician profile in addition to the JWT strategy's active-user account checks.

| Method/path | Input | Result/rules |
| --- | --- | --- |
| `GET /maintenance/technician/profile` | None | Own operational profile, no public directory or self-edit API |
| `GET /maintenance/technician/jobs` | `bucket=new|accepted|in_progress|completed|rejected|all`, default new; page 1; limit 20/max 50 | `{items,counts,total,page,limit,totalPages}`; server counts for five buckets; scheduledVisitAt ascending then updatedAt/ID descending; own current/history scope |
| `GET /maintenance/technician/jobs/:id` | ID | Current job view or deliberately minimal past-assignment view |
| `POST .../jobs/:id/accept` | None | Awaiting acceptance only; current assignee; assignment accepted |
| `POST .../jobs/:id/reject` | `{reason}` trimmed 5–1000 | Awaiting acceptance only; assignment rejected, current technician cleared, admin notified |
| `POST .../jobs/:id/status` | `{status:'on_the_way'|'in_progress',note?}` max 1000 | Accepted → on_the_way → in_progress; sent/rejected quotation blocks starting work |
| `POST .../jobs/:id/photos?kind=before|after` | Multipart `images`, max six per upload | Accepted/on_the_way/in_progress, max 12 each kind; updated technician view; mutation rate limit |
| `POST .../jobs/:id/notes` | `{note}` trimmed 2–2000 | Current working states only; at most 100 work notes |
| `POST .../jobs/:id/complete` | `{checklist:[{label,done}],summary?}` | In_progress only; checklist 1–20, nonempty labels max 160 and boolean done; every item true; summary max 2000; at least one after photo; moves to awaiting_customer_confirmation |

The default website checklist has four items: resolve/test, clean workspace, upload before/after images, customer walkthrough. **The service requires an after photo, not a before photo, and validates supplied checklist items rather than requiring exactly those four labels.** Do not silently strengthen completion rules. A missing quotation or draft does not impose the sent/rejected quotation start-work block. Technician final completion, assignment/reassignment, quotation/payment writes and profile availability changes are unsupported.

Technician buckets have operational meanings: new is current awaiting acceptance; accepted is current accepted; in_progress includes current on_the_way/in_progress; completed includes current awaiting_customer_confirmation/completed/disputed. Rejected includes the caller's rejected/withdrawn assignment history; all includes current and past assignments. The completed bucket count is therefore not a count of finally completed jobs. Use returned counts and labels that preserve these meanings.

## Exact job state machine and actors

These are normal edges from `maintenance.constants.ts`; specialized endpoints enforce additional actor and field checks. The generic admin status API does not grant every normal edge.

| Current | Normal next states | Authorized operation |
| --- | --- | --- |
| pending | under_review, cancelled | Admin review; customer/admin cancellation |
| under_review | assigned, cancelled | Admin assignment; cancellation |
| assigned | awaiting_technician_acceptance, rescheduling, cancelled | Admin dispatch path; admin reschedule; cancellation |
| awaiting_technician_acceptance | accepted, rejected, rescheduling, cancelled | Current technician accept/reject; admin reschedule; cancellation |
| accepted | on_the_way, rescheduling, cancelled | Current technician journey; admin reschedule; cancellation |
| rejected | rescheduling, cancelled | Admin reassignment path; cancellation |
| rescheduling | assigned, cancelled | Admin assignment path; cancellation |
| on_the_way | in_progress, rescheduling | Current technician start with quotation check; admin reschedule |
| in_progress | awaiting_customer_confirmation | Technician completion submission with checklist/after photo |
| awaiting_customer_confirmation | completed, disputed | Customer confirmation or complaint; admin permitted direct completion |
| completed | disputed | Customer complaint; rating is separate and does not change status |
| cancelled | none | Terminal normal workflow |
| disputed | none | Admin exception workflow only |

Admin exceptions (reason required): in_progress → rescheduling/cancelled; on_the_way → cancelled; awaiting_customer_confirmation → in_progress; disputed → rescheduling/in_progress/completed/cancelled. Generic admin targets are only under_review, rescheduling, in_progress, completed, cancelled and must be a normal/exception edge. Every generic change except under_review requires a reason; resume in_progress requires an assigned technician. Admin completion may bypass technician photo/checklist submission under these existing rules; do not add native admin powers or change that rule.

Customer cancellation is allowed from pending, under_review, assigned, awaiting_technician_acceptance, accepted, rejected and rescheduling; not after on_the_way. Online cancellation after that point is refused with support/complaint guidance.

Dispatch is atomic: under_review/rescheduling → assigned → awaiting_technician_acceptance, recording intermediate events. Reassignment additionally walks through rescheduling where necessary. Assignable starting states are under_review, rescheduling, rejected, awaiting_technician_acceptance, accepted, on_the_way, disputed. Pending must first be reviewed. Replacement needs a reason and a different technician; active/category/availability checks apply. Visit must be within 120 days, with a 15-minute past tolerance. A displaced technician's assignment is withdrawn and exact access ceases.

All workflow writes use a revision-conditioned commit; stale concurrent work returns 409, “Refresh and try again.” Same-state operations are not a generic idempotent-success mechanism. Refresh after conflicts; retain the user's safe draft and re-evaluate server actions. There is no general client idempotency key for creation, photos, notes, payments or complaints. Avoid automatic replay after ambiguous network failure; reconcile confirmed detail first. No generic customer reschedule/edit/delete API exists.

## Admin website contracts (documentation only)

All paths below begin `/admin/maintenance` and require backend admin role. Mutations use the existing rate-limit guard where declared in the controller. Never expose them as native technician/customer actions.

- `GET /overview`, `GET /requests`, `GET /requests/:id`, `GET /requests/:id/eligible-technicians`.
- `PATCH /requests/:id/status` `{status,reason?}` with the actor/state rules above.
- `POST /requests/:id/assign` `{technicianId,scheduledVisitAt,notes?,reason?}`; ID/date validation; notes/reason max 1000; replacement reason required.
- `PUT /requests/:id/quotation` `{inspectionCharge,laborCharge,materialCharge,additionalCharges?,notes?,send?,revisionReason?}`. Base/line amounts 0–10,000,000, max two decimal places; additional lines max 15, label nonempty/max 120; notes/revision reason max 1000. Server computes PKR total/version. Approved revisions require a reason and are blocked after payments; save/send obey quote-editable job states. `POST /requests/:id/quotation/send` sends an existing draft only.
- `POST /requests/:id/payments` `{amount,method,reference?,note?}`: amount 1–10,000,000/two decimals, method cash/bank_transfer/mobile_wallet/other; reference max 120, note max 500. Approved quotation required, cancelled jobs disallowed, overpayment refused. This records an externally made payment; it does not charge a customer or implement refunds.
- `PATCH /requests/:id/complaints/:complaintId` `{status,resolutionNote?}`, statuses in_review/resolved/closed; note max 1500 and mandatory for resolve/close. Complaint resolution is separate from request-state resolution.
- `POST /requests/:id/notes` `{note}` trimmed 2–2000, internal admin note.
- `GET/POST /technicians`, `GET/PATCH /technicians/:id`, `PATCH /technicians/:id/status` `{active,reason?}`. Create fields: name nonempty/max 100, email valid/max 254, normalized phone 10–15 digits, password 8–72, categories 1–7 valid keys; optional skills up to 30/max 60 each, serviceAreas up to 30/max 100 each, city max 100, availability available/busy/unavailable/on_leave, internalNotes max 2000. Update supports operational/contact fields but no password/email update DTO. Deactivation needs reason, cannot strand active jobs, and updates account/profile state.

Admin request list: page default 1, limit default 25/max 100; status/category incl all, location/search max 100, from/to ISO dates, openComplaints string true/false. Technician directory page 1/limit 25/max 100, search/category, state all/active/inactive, availability filter. No mutable category-management endpoint found.

## Photos, storage and retry

Dedicated private filesystem storage; optional storage override name is referenced in source but no environment values were inspected. Default is maintenance-private under configured property storage or uploads. This is distinct from public property images. JPEG/PNG/WebP only, 10 MiB each, file bytes/MIME verified, Sharp re-encoding/resize up to 2400×2400 without enlargement, EXIF/GPS stripped, generated filenames. Failed saves/commits attempt file rollback; no operational cleanup was performed.

Descriptors `{id,kind,url,uploadedAt}` use `/maintenance/requests/:id/images/:imageId` relative to the API base, **without `/api/v1` in that descriptor**. Native must resolve against the API base path, not simply API origin, and authenticate requests without token query parameters. Website `MaintenanceImage` fetches a Blob with authenticated Axios and uses an object URL. Existing mobile `RemoteImage` resolves public media without bearer headers; it cannot be reused unchanged for these private images. Add a dedicated account-scoped private image component/cache lifecycle; no public storage, insecure persistent photo cache or signed-link substitution.

Problem max eight, work max twelve per kind, request batch max six. No client image removal/order/replace endpoint or upload checksum/idempotency contract was found. Preserve server-confirmed uploads and reconcile ambiguous outcomes instead of blindly replaying. General file/PDF/video attachments are unsupported.

## Notifications

Generic JWT-scoped `/notifications`, not `/buyer/notifications`: `GET` accepts limit default 30/max 100 and unread string true/false, returns `{items,total,unreadCount}`. Items contain id/type/title/message/link/entityType/entityId/readAt/createdAt; newest occurredAt/ID first. Counts cover the full account feed even when the list is capped or unread-filtered. `PATCH /notifications/:id/read` returns `{id,readAt}` for own notification; `POST /notifications/read-all` returns `{updated}`. No cursor/page/type-filter API. Bulk read applies to the generic account feed, not just locally displayed maintenance items.

Events include request submission, assignment/reassignment/withdrawal, quotation sent/approved/rejected, job status changes, technician rejection, feedback and complaints/complaint updates. Service targets customer, current/previous technician and admins according to event/actor; dedupe keys prevent repeated notification records. Website `NotificationsPanel` loads on mount/manual refresh, supports individual/all reads; do not infer websocket/push/email delivery. No native push-registration workflow was found in this path.

Links may use legacy `/buyer/maintenance/:id`, `/technician/jobs/:id`, `/admin/maintenance/requests/:id`. Native must map only verified maintenance IDs into the matching role/session screen and keep admin links web-only. Do not blindly open arbitrary server strings or route by notification text. Generic notifications must stay separate from Phase 3F real-estate notification state and counts.

## Privacy and security findings

1. Customer requests are scoped by both ID and authenticated customer ID; foreign IDs return 404. Technician mutations require current assignment, not just membership in assignment history.
2. Current technician detail reveals exact address and contact name/phone only in post-acceptance states; no customer email is serialized there. Before acceptance only locality/city and permitted job context are shown. Past assignees receive minimal reference/title/category/locality plus their own assignment context, no job status/contact/exact address/images/work data.
3. Customer technician name/phone is withheld until post-acceptance state; internal notes/events, draft quotes and admin payment metadata are omitted. Use server actions/nullable fields; never rebuild hidden records from previous cache.
4. Private image read checks owner/current technician/admin. It does not independently require technician acceptance or `ActiveTechnicianGuard`: currently assigned pending technicians can access request photos, which may visually contain private information. Profile deactivation is not rechecked by this shared image route beyond JWT account checks/current ownership. This is a source finding, not proof of an exploitable deployed state; review policy before adding extra native disclosure or changing backend rules.
5. EXIF removal does not redact visible house numbers, documents or faces. Avoid public image loading and ensure media disappears on reassignment/account switch. Re-fetching a redacted detail must replace old rich data rather than merge its private fields.
6. No maintenance private-location invitation/coordinate mechanism exists in the audited domain. Maintenance uses its own private address DTO. Real-estate entrance-share tokens are a separate permission system and must not be used to grant technician access.
7. Reuse existing SecureStore, verified sessions, Axios 401 behavior and logout removal of private queries. New customer-care/technician keys need role/account/session-version scopes, cancellation, stale-result suppression, focus/foreground refresh, and memory-only private drafts. Do not infer technician-profile activation from the mobile role guard alone.

## Existing mobile inventory and missing work

- Completed foundation: Care login/registration, existing auth/session/roles, buyer versus technician route protection, admin exclusion, shared Axios/SecureStore/query client, design tokens/forms, installed image picker. Buyer can enter `/care`; technician home is `/technician`. `care/index.tsx` and `technician/index.tsx` both render `RolePlaceholder`.
- Existing buyer navigation labels Care as future functionality. Public marketplace/agent modules, image selection patterns, account/session request cancellation, query/error/empty/refresh states and mutation locking can inform new modules without changing those completed features.
- Missing: native service discovery/details, customer request CRUD-like supported operations, tracking/photos/quotes/payment/history/passport/complaints, generic Care notifications, active-technician verification/profile, technician dashboard/buckets/details/actions/work media/checklist and history. No dedicated maintenance API/models/private image loader or Care/technician private query scope currently implements these business workflows.

## API gaps and parity classification

| Capability | Classification / implementation consequence |
| --- | --- |
| Request create/list/detail/cancel, quote response, completion confirmation, feedback, complaints | Fully backend-supported; missing native |
| Technician own jobs/accept/reject/journey/start/notes/work photos/report | Fully supported with action/state/ownership rules; missing native |
| Private images | Backend-supported; new native authenticated media handling required |
| Operational dispatch/technician provisioning/quote/payment recording | Backend-supported admin website only; excluded from Android |
| Customer dashboard, payments/passport/complaint summaries | Partial aggregate support: `care-data.ts` takes latest 50 requests and at most 20 detail calls; no complete global aggregate endpoint. Label bounded samples or page all relevant records; never present truncated totals as global |
| Technician overview/history | Paginated API with authoritative bucket counts; website often requests page 1/limit 50. Use server counts, implement paging; do not derive total from first page |
| Service detail copy | Website editorial catalogue + backend request category keys; no CMS/detail API. Port approved existing content with attribution to source, no invented prices |
| Technician self-registration/edit/availability write | Unsupported; provisioning/profile edits remain admin operations |
| Customer edit/reschedule, assignment selection, delete, photos removal/reorder, generic attachments | No verified API; do not invent native operations |
| Online payment/refund/invoice gateway, separate passport records, category CRUD | Unsupported as independent services; existing records/views do not authorize new business workflows |
| Notification full history/type-scoped bulk read/push | Generic capped feed/read operations only; no paging/type filter/push registration found |
| Request/notes/photos mutation retry deduplication | Partial: revision conflicts protect concurrent updates but not replay after ambiguous success. Need reconciliation and local locks; full replay guarantee would need approved backend support |

## Recommended implementation phases and approval boundaries

1. New `mobile/src/features/property-care/` contracts, customer/technician session scopes, generic notification mapping and authenticated private media. Confirm image URI/header/cache behavior on Android before relying on it. No dependencies/configuration changes assumed.
2. Public service catalogue and customer workspace/request creation with resumable post-create photos; paged own list/detail, cancellation/quotes/completion/feedback/complaints. Add records views with explicit data coverage.
3. Active-technician access state, profile and server-counted/paged jobs, redacted history/detail, accept/reject, status, notes/work photos, completion checklist. Exercise reassignment while a detail/photo is open.
4. Role-specific generic notifications and validated legacy-link mapping; full account-switch/foreground/back-navigation and Phase 1–4 regression checks. Admin remains website-only throughout.

Likely new implementation files: `mobile/src/features/property-care/{types,api,session,queries,validation,notifications}.ts`; `mobile/src/components/property-care/{CareWorkspace,ServiceCatalogue,RequestEditor,RequestList,RequestDetail,CareRecords,CareNotifications,PrivateMaintenanceImage}.tsx`; `mobile/src/components/technician/{TechnicianWorkspace,TechnicianJobs,TechnicianJobDetail,TechnicianProfile}.tsx`; new focused Phase 5 tests and report. Names are proposals, not created files.

Existing protected files requiring separate approval before any modification:

| Exact file | Proposed need/change |
| --- | --- |
| `mobile/src/app/care/index.tsx` | Replace RolePlaceholder with new customer Care workspace under the existing buyer guard |
| `mobile/src/app/technician/index.tsx` | Replace RolePlaceholder with new technician workspace; enforce active-profile API access inside new code |
| `mobile/src/components/buyer/BuyerDashboard.tsx` | Replace future Care label with a native `/care` entry if requested for buyer integration |
| `mobile/src/features/marketplace/later.ts` | Public marketplace currently labels Maintenance as a later-phase handoff; inspect its callers and propose the exact native entry replacement before modifying |
| `mobile/src/app/_layout.tsx` (conditional) | Public service discovery cannot be placed inside the buyer-only Care guard. If adding an explicit public service route to the navigator, separately approve that route registration while preserving all existing guards |

Prefer view parameters within existing guarded routes to avoid root navigator changes. `mobile/src/app/_layout.tsx`, `features/auth/{session-store,roles,types,api}.ts`, shared `lib/{api-client,query-client,media-url}.ts`, `components/marketplace/RemoteImage.tsx`, all existing buyer/agent screens/tests and manifests/config remain protected and should stay unchanged. If actual implementation requires any of them, report the exact change and obtain separate approval. The Phase 4 agent-index approval does not authorize Phase 5 file edits. No protected changes are approved or applied by this audit report.

## Testing strategy, unresolved risks and validation

Future tests: exact DTO/query/envelope/pagination contracts; category/combined-description/phone/date limits; create then failed-photo recovery without duplicate request; all normal/exception actor transitions; quote start-work gating; before-photo optional versus after-photo required; feedback once; complaint/dispute separation; 409 reconciliation; own versus foreign request/job/media access; pending-acceptance address/contact redaction; past assignment minimal views; active technician versus inactive profile; account switches during fetch/mutation/image decode; generic versus real-estate notifications and bulk-read scope; safe links/back behavior; server bucket/global counts versus sample summaries; 401/logout; unchanged Phase 1–4 tests. Backend tests should run only after checking their script/database side effects and never against production. Device checks must explicitly verify authenticated image networking/cache clearing, picker/multipart behavior, keyboard and Android navigation.

Open decisions: whether pending technicians should see photos that may contain visible private details; acceptable native approach to private image caching and reassignment revocation; sample versus exhaustive customer aggregates; native handling of partial/ambiguous uploads without backend deduplication; generic notification bulk-read semantics and mapping legacy routes; whether browser editorial service copy should be ported in full. None requires guessing or changing backend rules during this audit. These are implementation decisions/review items, not requests for secrets or test accounts.

Read-only validation: SHA-256 baseline captured for 719 existing frontend/backend/mobile non-runtime files (excluding environment files, dependency directories, runtime/build artifacts and uploads). After report creation, compare every baseline hash and file presence and verify no other file was introduced; run `git diff --check` and explicit report whitespace check. No application tests, build, lint installation, emulator/device test, database action, dependency installation, server stop, deployment, staging or commit was performed. This audit establishes source behavior, not live-system correctness. Stop here; implementation requires user approval.

Validation results: all 719 baseline files remained byte-for-byte unchanged; no baseline file disappeared; the sole additional file was `mobile/PHASE_5_PROPERTY_CARE_AUDIT.md`. `git diff --check` passed and the explicit report trailing-whitespace check passed. Git status remained `?? mobile/`. Backend, frontend, source/tests/configuration, dependency manifests/locks and existing mobile work were preserved. The same report whitespace check was repeated after these audit clarifications.
