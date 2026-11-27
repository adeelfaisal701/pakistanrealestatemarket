# Phase 6A - Cross-Platform Integration Audit

Date: 2026-11-19. Project: Ghar Safar. Scope: current Android, Next.js website, and NestJS source in this checkout.

## 1. Executive summary

The Android application uses the existing backend for public discovery, buyer accounts, agent business tools, Property Care, and technician jobs. The main API and authorization boundaries are shared with the website. Admin remains website-only. This audit does not establish production or device readiness.

Five high-priority findings need review before wider integration testing:

1. An old asynchronous profile update can replace the current Android account identity after account switching.
2. A late authenticated 401 can sign out a newer Android session because the handler receives only a URL.
3. Native agency listings consume the wrong pagination envelope and fail against the actual backend response.
4. Backgrounding Property Care unmounts its forms, losing drafts and the local creation-recovery state.
5. Website URLs do not have a complete Android opening/mapping implementation; canonical property slugs and private workspace routes differ.

Other confirmed gaps include lost Care category preselection, old placeholder handoffs, missing native listing promotions/video playback, different impression rules, incomplete public-cache invalidation, partial-success handling for agency uploads, and conditional image-management URL incompatibility. Existing backend limitations include missing daily/weekly alert delivery and email delivery, and inconsistent enforcement of the buyer in-app notification preference for offers.

The existing mobile test suite passed **270/270**, with **0 failed, 0 skipped, 0 cancelled, and 0 todo**. Mobile TypeScript passed. These checks do not cover the confirmed contract and lifecycle defects below. Three in-memory probes reproduced the agency-envelope failure and the two session defects without live requests or repository changes.

**No Critical finding was confirmed.** High findings concern session integrity, a broken feature, lost user input, and missing cross-platform navigation. Medium findings concern workflow, media, synchronization, and analytics consistency. Low observations concern presentation parity and validation tooling. Classification describes source evidence, not a claim that a live exploit or production incident occurred.

## 2. Method, boundaries, and evidence standard

- Current implementation, controller registration, DTOs, services, route files, client adapters, and tests were inspected. Historical phase documents were not used as proof of current behavior.
- A SHA-256 inventory of 736 existing non-runtime files under `mobile/`, `frontend/`, and `backend/` was captured before work. Git initially reported `?? mobile/`; the mobile directory was already untracked.
- No environment files or secret values were inspected. Environment names mentioned here were confirmed in source. No live API, database, account creation, migration, provisioning, deployment, device test, or build was performed.
- Findings marked **bug** have a contradictory source path or an in-memory reproduction. **Gap/limitation** means an absent or narrower capability confirmed in current source. **Risk** means a possible consequence requiring further testing. None authorizes implementation.
- File references use repository-relative paths. The final appendix identifies exact files inspected, including targeted inspections; it does not imply every line of every listed file received a security review.

## 3. Integration architecture

| Boundary | Current implementation | Consequence |
| --- | --- | --- |
| Android | Expo Router screens in `mobile/src/app`; Zustand session; authenticated Axios; TanStack Query; role feature modules | Native needs an absolute API base and explicit URL mapping. |
| Website | Next.js App Router; browser Axios; localStorage session; feature-specific guards and state | Relative `/api/v1` can use the Next rewrite; browser routes are not native route definitions. |
| API | `backend/src/main.ts` sets `/api/v1`; `backend/src/app.module.ts` registers auth/users/properties/CRM/buyer/requirements/agencies/projects/notifications/maintenance/promotions | All endpoint paths in this report are relative to `/api/v1`. |
| JSON success | `TransformInterceptor`: ordinary result becomes `{success,statusCode,data:result}`; service `{data,meta}` becomes `{success,statusCode,data:result.data,meta:result.meta}` | Property pagination metadata is at the envelope's top level. Care pagination remains inside `data` because its result uses `items`. |
| Validation/errors | Global transformed DTO validation, whitelist and rejection of unknown fields; exception filter preserves HTTP errors and sanitizes unexpected errors | Clients must use the exact allowed payload, units, casing, and action routes. No compatibility may be inferred from TypeScript interfaces alone. |
| Authorization | JWT strategy re-reads account/role; role guards and services enforce feature/ownership rules | UI navigation is not an authorization boundary. Actual source includes `technician` as well as buyer/agent/admin. |
| Media | Public property/avatar/agency images; authenticated maintenance image bytes; published project documents; separate promotion media | Private images must never be converted into public URLs or opened through an unauthenticated external viewer. |
| Notifications | Buyer real-estate collection and generic account collection are separate | Their feeds, unread counts, and bulk-read operations must remain distinct. |

The development analytics-only backend module path is conditional in `app.module.ts`. It is not the full application and should not be used to demonstrate all feature integration.

### Authentication and account isolation

Both platforms use `POST /auth/login` with `{email,password}` and receive `{user,accessToken}` inside the JSON envelope. Public buyer/Care customer registration uses `POST /auth/register`; it is not a refresh-token exchange. Public agent self-registration is disabled: the native agent registration page explains that agents are invited/provisioned by an administrator. Technician accounts use the same login endpoint; technician provisioning is also an admin operation. Android excludes admin roles; the backend has a separate admin login path for the website.

There is no refresh-token or server logout/revocation endpoint in the inspected auth implementation. JWT lifetime comes from backend configuration, defaulting to seven days. Expiration requires signing in again. Local logout removes local credentials; it does not invalidate a copied JWT on the server. This is an existing contract limitation, not an Android regression.

Android SecureStore holds the token, user snapshot, and selected auth area. Restoration verifies `GET /users/profile` instead of trusting stored roles; transient restoration failures retain a retry/sign-out state. Session commits write the token last; logout suppresses token reads before cache subscribers run. The website uses localStorage and route guards that verify the same profile endpoint. Browser storage and SecureStore do not synchronize sign-in across platforms.

Native role routes are guarded in `mobile/src/app/_layout.tsx`: buyer/Care require buyer; agent tools require a completed agent profile; completion has its own guard; technician requires technician. The backend also checks active accounts. Requirements add `VerifiedAgentGuard`, requiring an active, verified, completed agent. Technician job routes add `ActiveTechnicianGuard`. Property/CRM role checks do not imply every agent must satisfy the stricter requirements guard.

Private query prefixes include account and session version:

- Buyer: `['private','buyer',accountId,version,...]`.
- Agent: `['private','agent',accountId,version,...]`.
- Care: `['private','property-care',role,accountId,version,...]`.

These feature session wrappers abort requests on identity changes and reject late results. Root logout removes private queries. This is useful protection, but it does not repair the unguarded foundational profile/401 paths in H1/H2. No backend cross-account authorization bypass was demonstrated.

## 4. API contract inventory and platform comparison

`E<T>` below means the normal JSON envelope with `data:T`. `P` means public; `B` means authenticated buyer; `A` means authenticated agent with completed profile where the role guard applies; `VA` adds active/verified requirements checks; `T` adds active technician profile. Ownership/recipient checks still apply. Admin-only operations are outside native scope.

| Major feature | Exact method/path and request | Response/pagination/filtering | Website and Android comparison |
| --- | --- | --- | --- |
| Login/restore | `POST /auth/login {email,password}`; `GET /users/profile` | `E<{user,accessToken}>`; `E<profile>`; no refresh token | Shared contract; storage and stale-response handling differ (H1/H2). |
| Registration | P `POST /auth/register {name,email,phone,password,role?:'buyer',city?}` | Registration acknowledgement, not token; password 8-72 characters with a letter and digit; phone 10-15 digits optionally prefixed + | Native buyer sends buyer role; Care customer omits role and defaults to buyer. Agent entry is invite-only information, not self-registration. No native admin/technician self-provisioning. |
| Public property search | P `GET /properties` | `E<property[]>` plus top-level `meta:{total,page,limit,totalPages}`; page >=1; limit <=100 (clients normally 20) | Native search and website send city, area, purpose, type, prices, areas/unit, bedrooms, feature, and sort. Agent agency reader is incompatible (H3). |
| Search values | Query `purpose=Sale\|Rent`; types House/Flat/Upper Portion/Lower Portion/Plot/Commercial; units Marla/Kanal/SqFt/SqYd | Sort newest/price_asc/price_desc/featured; feature uses validated `group:key` | Matching native search model; keyword maps to backend `area`, not full-text title search. No unit conversion is implied. |
| Property details | P `GET /properties/:id` (ObjectId) | `E<public property>`; private entrance excluded | Both display public projection; website extracts ObjectId from canonical slug-ID (H5). |
| Public directories | P `GET /users/public/featured-agents`, `/users/public/agents`, `/users/public/agents/:id`, `/users/public/featured-agencies`, `/users/public/agencies?name=`; `GET /agencies/public?name=` | Arrays or profile objects; no page contract on directory lists | Both use backend directories; featured agents capped by server; native agency route requires name, website resolves slug. |
| Projects/documents | P `GET /projects`, `/projects/featured`, `/projects/:slug`, `/projects/media/:filename` | Project arrays/detail; published/enabled document authorization; document route returns raw PDF/image bytes | Native uses external HTTP(S) document opening; web supports browser viewing. No native offline PDF viewer. |
| Buyer overview/profile | B `GET /buyer/overview`; `GET/PATCH /buyer/profile` | Overview counters; profile with preferences. Patch identity and preference fields only | Shared contract; native identity refresh is guarded within buyer module. Overview counters are distinct from notification unread count. |
| Notification preferences | B `GET/PATCH /buyer/preferences/notifications` with optional `{inApp,email}` | `E<{inApp,email}>` | Both expose preferences; no inspected email delivery implementation (M8); offer preference inconsistency (M9). |
| Saved properties | B `GET /buyer/saved-properties?sort=recent\|price_asc\|price_desc`; `GET /buyer/saved-properties/ids`; `POST /buyer/saved-properties {propertyId}`; `DELETE /buyer/saved-properties/:propertyId` | `E<{items,total}>`; ids array; mutation confirmation. No page/cursor parameter | Both share account-owned records and public availability projection. Total/visible records should not be interpreted as all historical saved IDs. |
| Saved searches | B `GET/POST /buyer/saved-searches`; `PATCH/DELETE /buyer/saved-searches/:id` | Create `{name,filters,frequency}`; patch adds `alertsEnabled`; returns search with matchCount. Frequencies instant/daily/weekly/off | Shared whitelist: city,area,purpose,propertyType,minPrice,maxPrice,minArea,maxArea,areaUnit,bedrooms. Feature and sort are not saved-search criteria. Native marketplace prefill validates this subset. |
| Recommendations | B `GET /buyer/recommendations` | `E<{items,personalized}>`; server preference-based selection/fallback; bounded result, no paging | Both use same source; web dashboard shows a smaller preview, native offers dedicated list. Different preview counts are not a contract defect. |
| Buyer inquiries | B `GET /buyer/inquiries`; `POST /buyer/inquiries {propertyId,message}` | Conversation list (server cap 200); creation `{conversation,...}`; no inbox paging contract | Both share buyer conversations, separate from visitor identity. Creating an inquiry is not the UUID message-send contract. |
| Buyer messages | B `GET /buyer/conversations/:conversationId`; `GET/POST /buyer/conversations/:conversationId/messages` | GET `before,limit`; `{messages,hasMore,nextBefore}`; native requests 30. POST `{content,idempotencyKey}`; content 1-2000 nonblank chars | Shared cursors/read side effects; native merges overlapping pages and retains send UUID for retry. GET messages can mark incoming messages read. |
| Visitor chat | P `POST /messages/visitor-session`; `POST /messages/properties/:propertyId/conversation`; `GET /messages/visitor/conversations/:conversationId`; `GET/POST .../:conversationId/messages` | Visitor-session identity; subsequent requests use `X-Visitor-Session`; cursor messages; UUID sends | Native has dedicated bearer-free interaction client and separate visitor storage. Visitor chat does not automatically become a signed-in buyer inbox record across devices. |
| Buyer requirements | B `GET/POST /requirements/buyer`; `GET/PATCH/DELETE /requirements/buyer/:id`; `POST .../:id/publish\|pause\|close` | Requirement fields title,description,purpose buy/rent,type,location and optional budget/area/unit/bed/bath criteria; arrays/detail include offers; no buyer list paging | Both preserve draft edit/delete rules and server transitions; requirement purpose casing differs intentionally from property purpose. Nullable update criteria clear fields per existing DTO. |
| Received offers | B `POST /requirements/buyer/:id/offers/:offerId/accept\|reject` | Offer status and linked conversation; legacy fallback can start buyer inquiry | Both use server-owned acceptance, not a local status toggle. Published requirement and pending-offer checks can return 409. |
| Agent requirements/offers | VA `GET /requirements/agent`, `/requirements/agent/properties`, `/requirements/agent/offers`; `POST /requirements/agent/:id/offers {propertyId,message?}` | Published requirements capped at 100; eligible own properties; own offers; one offer per agent/requirement; message <=1500 | Native local ranking is a presentation aid; backend eligibility/verification remains authoritative. No client can fetch additional pages absent server support. |
| Buyer real-estate notifications | B `GET /buyer/notifications?limit=100`; `PATCH /buyer/notifications/:id/read`; `POST /buyer/notifications/read-all` | `{items,total,unreadCount}`; `{id,readAt}`; `{updated}`. Limit capped 100; no cursor | Same collection on both; native validates typed IDs, suppresses unknown unsafe destinations, and refetches authoritative totals after writes. |
| Agent inventory | A `GET /properties/agent/my-listings`; `GET /properties/manage/:id`; `POST /properties`; `PUT /properties/:id` | Own listing array/detail. Create title,description,purpose,type,positive price/areaSize,areaUnit,location,optional features/submissionMode inventory or advertise. PUT is full DTO | Native supports create/edit, inventory vs advertisement, photos and server confirmations; no backend paging for own listing array. |
| Inventory lifecycle | A `PATCH /properties/:id/inventory-status {status}`; `DELETE /properties/:id {confirmation:'ARCHIVE PROPERTY'}`; `PATCH /properties/:id/archive {confirmation:'RESTORE PROPERTY'}` | Server ownership and transition results | Native archive uses existing soft lifecycle; no native hard-delete/admin moderation. |
| Property photos | A `POST /properties/:id/images` multipart `images`; `PUT /properties/:id/images/order {images}`; `DELETE /properties/:id/images {url}` | One upload per request, <=10 MiB; exact stored URL permutation/order; absolute HTTP(S) removal DTO | Native sequentially resumes confirmed progress; relative/normalized URLs can prevent management (M7). |
| Advertisements | A `GET /properties/agent/my-ads`; `POST /properties/:id/advertisement`; `PUT /properties/advertisements/:id/status {status}` | Advertisement objects and server transitions; published/paused/ended actions subject to inventory/moderation rules | Shared contract. Native actions can still be rejected by server; visible buttons are not proof of eligibility. |
| Agent analytics/activity | A `GET /properties/agent/analytics?days=1\|7\|30`; `GET /properties/agent/activity`; `GET /crm/activity` | Live totals/daily/per-property analytics and activity arrays | Native uses live metrics; no fabricated success/offline counters. These are not the admin promotion campaign reports. |
| CRM | A `GET/POST /crm/leads`; `GET /crm/stats`; `PATCH /crm/leads/:id/status {status,notes?}` | Lead arrays/stats; optional status filter; create clientName/clientPhone plus optional email/property/status/source/budget/city/notes | Both use owned leads. No paging contract or generic edit/delete capability should be invented. |
| Agent messaging | A `GET /messages/agent/unread-count`; `GET /messages/agent/conversations?q=`; `GET /messages/agent/conversations/:id`; `GET/POST .../:id/messages` | Unread **conversation** count; inbox; cursor message page; UUID send | Shared source; native polling/read acknowledgements are separate from generic notifications. |
| Agent profile | Agent `PATCH /users/agent/profile` multipart `agencyAddress`, optional `avatar` | Profile object; avatar JPEG/PNG/WebP <=10 MiB; role enforced in controller | Personal name/email/phone editing is not provided by this endpoint. Native follows write with another profile read (M6). |
| Agency management | Agent `GET/PATCH /agencies/manage/profile`; `DELETE /agencies/manage/agents/:id` | Multipart profile fields; `galleryUrls` JSON retained URLs; logo/cover one each, gallery <=20; active associated agent required | Shared profile/rename affects associated agents. Native pagination defect H3 and partial-success issue M6; not an individual agent's private agency copy. |
| Private entrance/share | A `GET/PUT /properties/:id/private-location`; `GET/POST /properties/:id/location-shares`; `DELETE .../location-shares/:shareId`; authenticated recipient `POST /properties/private-location/access {token}` | PUT numeric latitude/longitude/address; create recipientEmail; returns shareUrl/expiry. Bound to buyer, expiry, revocation and current published advertisement | Native agent creates/revokes links; native recipient route missing. Website recipient handoff is available. Never turn fragment token into public listing data. |
| Care categories/create/list | P `GET /maintenance/categories`; B `POST/GET /maintenance/requests` | Create title 5-120,description 15-3000,category,propertyType,address `{line,area,city}`, optional date/time/contact; list scope all/active/completed/cancelled, page/limit <=50; `E<{items,total,page,limit,totalPages}>` | Same operational contract; native services lose category preselection (M1). Native list uses limit 20. |
| Customer Care detail/actions | B `GET /maintenance/requests/:id`; `POST .../:id/cancel {reason?}`; `POST .../:id/quotation/respond {decision:approve\|reject,note?}`; `POST .../:id/confirm-completion`; `POST .../:id/feedback {rating,comment?}`; `POST .../:id/complaints {subject,description}` | Detail with server `actions`; state, feedback and revision checks. Recorded payments/quotations are read from detail | Both support quotation response, confirmation, feedback and complaints. No customer payment gateway, payment recording, dispatch, or quotation authoring contract. |
| Care photos | B `POST /maintenance/requests/:id/images` multipart `images`; buyer/current technician/admin `GET /maintenance/requests/:id/images/:imageId` | <=6 files/upload, <=10 MiB each, <=8 problem photos. GET raw authenticated bytes with `Cache-Control: private, no-store` | Native fetches arraybuffer into memory; website fetches blob/object URL. Backend checks request ownership/current assignment for every image. |
| Technician work | T `GET /maintenance/technician/profile`; `GET /maintenance/technician/jobs`; `GET .../jobs/:id`; `POST .../jobs/:id/accept\|reject\|status\|photos\|notes\|complete` | Jobs bucket new/accepted/in_progress/completed/rejected/all, page/limit <=50, items/counts/pagination. Reject `{reason}`; status `{status:on_the_way\|in_progress,note?}`; photos multipart plus kind=before/after; notes `{note}`; complete `{checklist:[{label,done}],summary?}` | Shared transitions. Complete requires in-progress, completed checklist and after photo; final completion belongs to customer. Past assignees receive minimal history, not current private contact/address. |
| Generic notifications | Any authenticated account `GET /notifications?limit=100&unread=true\|false`; `PATCH /notifications/:id/read`; `POST /notifications/read-all` | `{items,total,unreadCount}` with link/entity metadata; bounded latest feed, no cursor; account-owned read writes | Care and technician use this collection. Native bulk-read clearly covers all generic account notifications, including beyond visible feed. |
| Promotions | P `GET /promotions/serve?placement=&device=mobile&city=&propertyType=&purpose=`; `POST /promotions/events {campaignId,type,placement,device,visitorId}`; `GET /promotions/media/:filename` | Enabled placement/settings/campaigns; event tracked/duplicate result; raw streamed media | Shared serving contract; native omits one placement and video events (M3), and Home impression definition differs (M4). |
| Property analytics/reporting | P `POST /properties/:id/view\|call-click\|whatsapp-click {visitorId,viewId?}`; P `POST /reports {targetType:'property',targetId,category,details,reporterName?,reporterEmail?,reporterPhone?}` | Tracking confirmations; report acknowledgement/error; server validation/dedup/rate rules | Native contact/share/report workflows exist. View ID is required for view tracking; analytics failure must not block contact action. |

Error comparison: native shared Axios has a 15-second default timeout, no automatic retries, server-message extraction, and network/timeout copy; uploads use 120 seconds and private photos 30 seconds. Buyer APIs additionally validate response shapes and map access/rate errors. Care refetches after failed mutations; agent mutation catch generally reports the error without equivalent reconciliation. The website uses similar API errors but feature-specific local state rather than one native query lifecycle. HTTP 400/422 correction, 401 expiration, 403 eligibility, 404 ownership/missing record, 409 conflict, 413 upload size, 429 throttling, and network ambiguity need distinct tests. No server guard was weakened by this audit.

Additional payload details: visitor-session creation sends `{propertyId}`; starting a visitor conversation sends `{visitorName,visitorEmail?,visitorPhone?}` with the visitor header. Visitor message POST sends `{content,idempotencyKey}`; message content is nonblank and <=2000 characters. Agent profile PATCH is multipart `agencyAddress` plus optional `avatar`. Agency text fields are name, description, agencyType, officeAddress, city, phone, email, website, and optional JSON `galleryUrls`, alongside logo/cover/gallery files. Private-location PUT latitude/longitude are numbers in valid geographic ranges. Technician completion accepts 1-20 checklist items with boolean done; reject reason requires at least five characters. These payloads are distinct from role flags, arbitrary status patches, or caller-supplied ownership IDs.

Promotion serving explicitly requires an enabled placement, ACTIVE campaign, startsAt <= now, absent/future endsAt, matching device, and nonempty media. Explicit city/type/purpose mismatches are excluded; unknown context remains eligible. Priority/relevance/display order affect selection. Native promotion requests are bearer-free and declare device mobile. Promotion visitors and property-analytics visitors are anonymous per-install/browser identities, not a shared cross-platform account reach identifier. Website optional Google Analytics is confined to public layout code; native has no matching GA integration. Property engagement analytics and promotion campaign analytics are separate systems.

## 5. Navigation and URL comparison

| Destination | Website | Current Android | Assessment |
| --- | --- | --- | --- |
| Property | `/property/<slug>-<ObjectId>` (legacy ID redirects) | `/property/<ObjectId>` | Internal native IDs valid; web slug needs parsing (H5). |
| Search | `/properties?...` | `/properties?...` | Filters substantially align; web `keyword`/`area` maps to locality. |
| Agent | `/agents/:id` | `/agents/:id` | Similar path; no verified HTTPS app association. |
| Agency | `/agencies/:slug` | `/agencies/profile?name=<exact name>` | Requires slug-to-name mapping. |
| Project | `/projects/:slug` | `/projects/:slug` | Similar path; external document viewer is a separate handoff. |
| Saved properties/searches/recommendations | `/buyer/saved-properties`, `/buyer/saved-searches`, dashboard | `/buyer?view=...` | Internal routes implemented; website paths not equivalent. |
| Requirements/offers | `/buyer/requirements/:id` | `/buyer?view=requirement\|offer&id=...&buyerSession=...` | Session marker deliberately rejects stale internal links. Not a durable external-link token. |
| Messages | Buyer inquiry destination; `/agent/calls?conversation=...` | Buyer/agent root `view=conversation` plus id and session marker | Needs approved external-link resume/validation design. |
| Real-estate notifications | `/buyer/notifications` | `/buyer?view=notifications` | Native typed notification mapping creates valid current-session internal routes. |
| Care requests | `/care/requests/:id`, legacy `/buyer/maintenance/:id` | `/care?view=detail&id=...&careSession=...` | Native generic notification mapper allowlists both buyer web patterns. |
| Technician jobs | `/technician/jobs/:id` | `/technician?view=detail&id=...&careSession=...` | Native mapper rejects other-role destinations. |
| Private location recipient | `/shared-location#<token>` | No recipient screen/route | Explicit browser handoff remains necessary. |

`app.json` declares the `gharsafar` scheme, but no Android HTTPS intent filters or iOS associated domains. No `+native-intent` adapter or native shared-location route was found. Configuration therefore does not establish verified website links. OS resolution, cold starts, installed browser behavior, and delayed login return paths remain untested. Native sharing uses a fixed public marketplace origin; whether that origin matches the intended deployed website was not verified.

## 6. Notifications and delivery channels

| Channel | Implemented behavior | Limitation |
| --- | --- | --- |
| Buyer in-app real estate | Six known types: saved_search_match, property_published, price_changed, availability_changed, conversation_message, requirement_offer. Own feed/read/read-all, authoritative counts, allowlisted typed destination IDs | Latest 100 only; no history cursor. Native entry/feed refresh on activation/mount/manual refresh, without a notification polling interval. |
| Care/technician in-app | Generic account feed with link/entity metadata; native role-aware request mapping; 15-second focused/foreground polling; account-scoped caches | Not a Care-only server filter. Unknown/external/admin links are displayed without navigation. Bulk read affects entire generic account feed. |
| Agent in-app | Unread conversation count and live inbox/messages | Website top bar explicitly says agent notifications are unavailable. No completed native general agent notification center; unread conversations must not be relabeled total unread messages. |
| Email | Preferences can be stored | No email provider/send path found in inspected application source/manifests. A preference is not delivery (M8). |
| Push | No native push registration/provider/dependency or backend push send path found | Unsupported; no requirement to add a provider is inferred. |
| Scheduled saved-search alerts | Instant path matches enabled searches on property events | Daily/weekly can be selected/stored but no corresponding scheduler was found (M8). |

Read state is server-owned and can converge across clients after refresh. Neither shared account storage nor an in-app unread badge implies real-time cross-device delivery. Requirement-offer notifications bypass the same `inApp` check used by message/property notifications (M9).

## 7. Media and document behavior

| Media | Server and client controls | Remaining issue |
| --- | --- | --- |
| Property/avatar/agency | JPEG/PNG/WebP, <=10 MiB; backend validates file bytes and claimed type; filesystem-managed storage; public image endpoint | Display normalization can alter the string later required for exact-URL management (M7). |
| Agent listing photos | Sequential one-file upload; client retains confirmed ID/URL progress; separate order/delete; local busy/creation ambiguity guards | Server does not offer an upload idempotency key. A lost response can leave an already saved photo unknown to client. |
| Agency photos | One logo, one cover, up to 20 gallery images; maximum 22 multipart files; retained gallery URLs checked against existing list | Write-plus-profile-read chain can report failure after successful upload and replay files (M6). |
| Care/technician photos | Six per batch; eight problem photos total; 12 before and 12 after; active-state/action checks and server revision conflicts | No upload deduplication/resumable binary protocol. Native instructs refresh/check before explicit retry. Picker lifecycle risk remains unverified (R1). |
| Private photos | Backend own buyer/current technician/admin check; no public maintenance URL. Native authenticated arraybuffer, content-type/size check, base64 data URI, session key, gcTime 0, cancellation/removal on blur/background. Web authenticated blob and revoked object URL | Multiple large images can consume substantial native memory; no device memory measurement (R2). Already displayed pixels are not remotely retractable until refresh/cleanup. |
| Project payment plan | Published/enabled project document endpoint; backend PDF limit 10 MiB and validation; native safe HTTP(S) URL passed to external opener with error UI | External viewer availability, PDF behavior and offline access unverified. It is not an embedded native document viewer. |
| Promotion video | Web video playback with view/completion analytics; native poster/image only | Native video media/event parity incomplete (M3). |

The generic Multer file-count error copy in the global exception filter is written for a single image even though Care/agency endpoints allow batches. This is a pre-existing error-message observation; per-endpoint limits above remain authoritative.

## 8. Search, discovery, and role workflow parity

Search purpose/type/unit/filter/sort values substantially match the website and backend DTO. Public listings require published/available, visible/unremoved/unarchived inventory and an active published advertisement in the normal registered service. Saved searches use a narrower backend whitelist; omitting feature/sort from a saved search is an existing contract limitation. City/locality matching is case-insensitive; keyword is locality, not general text search. Area numeric filters apply with the selected unit; no universal unit normalization is implemented here.

Home follows the website's phone layout: featured agents, agencies, popular locations, projects, and the three Home promotion slots. Its six featured-sorted properties feed popular-location counts. Those counts describe a bounded fetched subset, not an authoritative city inventory total. This limitation is shared with the website phone layout and must not be marketed as global counts. Categories such as Shops/Plaza map to Commercial. Soon location tiles are presentation choices; search can still accept other cities.

| Role/workflow | Android status compared with website | Backend boundary / outstanding gap |
| --- | --- | --- |
| Buyer dashboard/profile | Counters, identity/preferences, saved records and recommendations implemented | Care still appears in future areas despite available Care workspace (M2). |
| Buyer messaging | Inbox, conversation, older pages, sends/read state implemented; separate guest chat | No sockets/push/offline send queue; inbox server cap is pre-existing. |
| Buyer requirements/offers | Draft CRUD, publish/pause/close, offers accept/reject and conversation handoff implemented | Server owns transitions; local client cannot guarantee atomic outcomes when network result is lost. |
| Buyer Care | Create/list/detail, photos, quotation response, cancellation, feedback, complaints, confirmation, recorded payments/history implemented | Lost background form state (H4); selected category lost (M1); aggregate views simpler (L1). |
| Agent dashboard | Live listings, CRM counts, analytics, activity implemented | Public caches/old CTA wiring not fully connected (M2/M5). |
| Listings/ads | Inventory/advertise, edit, archive/restore, status actions, photos implemented | Server rejects invalid ad actions; conditional URL management gap M7. |
| CRM/messages | Leads/status, inbox/search, cursor chat and unread conversations implemented | Generic agent notification center absent on website too. |
| Agency | Shared profile/team/media tools implemented | Broken native public-listing pagination H3; partial upload success M6. |
| Requirements/offers | Published requirements, eligible own properties, submit/own offers, conversation handoff | Verified-agent restriction is preserved; no native bypass for unverified users. |
| Private entrance | Edit, recipient-bound create/revoke/share implemented | Recipient viewing remains web-only (H5); token privacy and server checks must be preserved. |
| Technician | Profile, assigned/current/history buckets, accept/reject, on-the-way/start, notes, before/after, completion report implemented | Server withholds exact address/contact until acceptance and removes private detail from past assignees. Customer confirmation is a buyer action, not technician self-completion. |
| Admin | Website tools remain authoritative | No native admin scope is proposed. |

## 9. Cache, synchronization, and reliability

Native queries default to retry false, staleTime 60 seconds, and refetchOnWindowFocus false. No native `focusManager`, `onlineManager`/NetInfo, or persistent query-cache integration was found. Public query functions commonly do not consume a Query cancellation signal. Role modules have explicit activity/cancellation logic; this is not uniform across the whole application.

Agent inbox/messages poll at roughly four seconds, unread conversations at 15 seconds, and buyer requirements at ten seconds while active. Care list/detail/profile/notifications poll where enabled at 15 seconds. Buyer notification reads are activation/manual driven. No offline mutation queue or guaranteed delivery is implemented. Lost connectivity requires refresh/retry; reconnect/foreground behavior must be validated per surface rather than assumed from TanStack defaults.

Successful buyer writes invalidate relevant saved/profile/recommendation/overview families; notification writes serialize and re-read authoritative totals. Care writes update confirmed detail and invalidate its session family; failure also triggers reconciliation. Agent writes invalidate selected private families, property detail, and property search, but miss Home/directory caches (M5). Other devices have no immediate cache invalidation signal.

Local duplicate-submission locks protect simultaneous taps within their component/session scope. Message UUIDs provide stronger server-side replay protection. Listing/Care creation guards protect an ambiguous result while their component remains mounted; those guards are not durable across remount/process death, and H4 makes Care remounts routine. No claim of exactly-once request creation or uploads is justified by current tests.

## 10. Confirmed findings and prioritized recommendations

### Critical

None confirmed in this source audit. This does not certify the deployed system or replace a security assessment.

### High

**H1 - Stale profile completion/update can replace a newer identity (bug; reproduced).**

- Evidence: `mobile/src/features/auth/session-store.ts:116` (`refreshProfile`) and `:127` (`setUser`) do not capture/check session version or account before/after awaits. `mobile/src/app/agent/profile-completion.tsx` calls `setUser` after asynchronous profile reads/writes without binding that result to its originating account. Endpoints: `GET /users/profile`, `PATCH /users/agent/profile`.
- Expected: results for session A cannot modify session B or resurrect A's identity after logout.
- Actual: an in-memory probe loaded the real session store with fake storage/API, delayed A's `saveUser`, signed out A and signed in B, then resolved A. State became `signedIn` with user A while B was the newer session.
- Impact: wrong identity/role navigation and cache-session identity; confusion between current token and displayed user. Backend checks still use the token; no server cross-account data access was demonstrated.
- Recommended resolution: separately approve protected auth changes; bind profile refresh/setUser and completion effects to account/session version and cancel/ignore stale work. Test switch/logout during every await, including secure-storage completion.

**H2 - Late authenticated 401 can terminate a newer session (bug; reproduced).**

- Evidence: `mobile/src/lib/api-client.ts` passes only request URL to the unauthorized handler; `mobile/src/features/auth/session-store.ts:154` checks current signed-in status but not the originating token/session. `/users/profile` immediately signs out; another URL starts unbound profile verification.
- Expected: A's rejected request cannot sign out B, and A's verification result cannot affect B.
- Actual: a probe signed in B, delivered the captured handler a stale `/users/profile` 401, and observed `signedOut`. The synthetic delivery models the missing request/session association; no live accounts were involved.
- Impact: intermittent logout during switching/slow networks; verification work can cross session boundaries. This is a client session-integrity defect, not proof of revoked-token acceptance.
- Recommended resolution: associate request/verification with an immutable session generation and suppress old 401 outcomes; preserve endpoint-specific verification behavior. Add late profile-401 and delayed verification-401 tests.

**H3 - Agency public listings read the wrong envelope (bug; reproduced).**

- Evidence: `mobile/src/features/agent/api.ts:47` calls `get<{data,meta}>`, which has already unwrapped the envelope, then reads `result.meta.total`. `backend/src/modules/properties/properties.service.ts` `findAll` returns `{data:array,meta}`; `backend/src/common/interceptors/transform.interceptor.ts` exposes array and meta as envelope siblings. Public mobile search and `frontend/src/lib/public-properties.ts` handle this correctly.
- Expected: `GET /properties?agencyName=...&page=...&limit=6&sortBy=newest` displays listings and total pages.
- Actual: the real native adapter given the backend wire envelope threw `TypeError: Cannot read properties of undefined (reading 'total')`. `mobile/test/phase-4-agent.test.cjs:144` supplies an extra nested `{data,meta}` inside the mock's unwrapped data, masking the mismatch.
- Impact: agency listing section errors even with valid server data.
- Recommended resolution: approve a native adapter correction using top-level envelope metadata; add a wire-envelope contract test using actual interceptor behavior. Preserve existing assertions; add realistic coverage instead of weakening tests.

**H4 - Care background/blur unmounts forms and recovery state (bug; source-confirmed).**

- Evidence: `mobile/src/components/property-care/CareWorkspace.tsx:35` renders its entire active screen only when `allowed && active`; `mobile/src/features/property-care/hooks.ts` sets activity false on blur/non-active AppState. `RequestEditor.tsx:11` stores form locally, and `:12` stores uncertain/created refs locally; `RequestDetail.tsx` stores work notes/checklist/complaint drafts locally.
- Expected: temporarily backgrounding a valid session pauses reads/hides private photos while retaining its in-memory unfinished form and confirmed/uncertain submission state.
- Actual: the editor/detail subtree unmounts, discarding all local state. Native agent workspace keeps its screen tree mounted while controlling reads; website forms also do not depend on AppState.
- Impact: lost user input; ambiguous creation guard is lost on resume, increasing duplicate-request risk after an unconfirmed write. Whether the native picker itself triggers this sequence requires device verification (R1).
- Recommended resolution: keep session-keyed work state mounted across transient inactivity, while separately pausing queries and clearing private photo bytes. Do not persist private drafts insecurely. Test blur/background/resume during editing, picker, create response, upload, and confirmation.

**H5 - Website-to-Android URL integration is incomplete (confirmed capability gap).**

- Evidence: `mobile/app.json`, `mobile/app.config.ts`, `mobile/src/app` route inventory, `mobile/src/features/marketplace/routes.ts`, `mobile/src/features/buyer/routes.ts`, Care/agent root routers, and website property/agency pages. Property fetch requires an ObjectId; website canonical property path is slug-ID. No HTTPS app association/native-intent adapter/private-recipient route was found.
- Expected: approved shared website destinations either resolve into the correct guarded native screen after login or have an explicit browser handoff.
- Actual: several native paths/parameters differ; process-local session markers cannot be copied from durable web URLs. A web slug passed directly to native property fetch fails validation. Similar agent/project path names alone do not establish OS-level opening.
- Impact: shared properties, offers/messages, maintenance jobs, and private entrance links cannot be called fully integrated across platforms.
- Recommended resolution: agree a route mapping and browser-fallback policy first; then separately approve route/config/protected-file changes. Validate IDs and authorize after restoration. Keep private share tokens out of logs/analytics/query caches and preserve recipient binding. No deep links were implemented here.

### Medium

**M1 - Selected Care service is discarded (bug; source-confirmed).**

- Evidence: `CareWorkspace.tsx:39` maps category buttons to `open('new')` with no category; `RequestEditor.tsx:11` defaults to the first category (plumbing). Website `frontend/src/lib/property-care-services.ts:226` passes category to `/care/new`; `CustomerMaintenanceRequestForm.tsx` validates initial category.
- Expected/actual: selecting AC/electrical/etc should preselect that category; native opens Plumbing unless the user corrects it.
- Impact: wrong service request and avoidable correction. Endpoint: `POST /maintenance/requests`.
- Recommended resolution: pass/validate the selected backend category in the native form and test every category. Preserve explicit user edits.

**M2 - Completed workspaces still have placeholder handoffs (confirmed navigation gap; existing scope boundary).**

- Evidence: `mobile/src/components/buyer/BuyerDashboard.tsx:24` lists Property Care as future; `HomeSections.tsx:357` sends Post Property to `laterHref`; `SiteFooter.tsx:76` has a Post Free Listing later fallback; `features/marketplace/later.ts` contains these planned-area entries. Care and agent workspaces are mounted in the approved role entries.
- Expected/actual: implemented role workflows should be discoverable from approved public/buyer entry points; some controls still advertise later availability.
- Impact: users can miss functioning Care/listing tools. This does not mean every placeholder is wrong: terms/privacy/verification pages have separate scope and may also be absent on the website.
- Recommended resolution: inventory and approve only applicable entry changes, preserving authentication/role destinations and existing valid handoffs. Do not broadly replace all later routes.

**M3 - Promotion placement/media parity is incomplete (confirmed capability gap).**

- Evidence: `mobile/src/app/properties.tsx` has no sponsored insertion. Native mounts home_featured, agencies_section, projects_section, property_detail_content, property_detail_similar. Website `properties-client.tsx` inserts `listings_inline` by server interval/max settings. Native `SponsoredSection.tsx` renders video posters, while web `SponsoredCarousel.tsx` plays video and sends video_view/video_complete.
- Expected/actual: all approved campaign placements/media should behave consistently or be explicitly labeled unsupported; native supports five of the six named placements and no video playback/events.
- Impact: different campaign reach/experience and incomparable video metrics. Endpoint: `/promotions/serve`, `/promotions/events`.
- Recommended resolution: approve listing placement and media scope separately; preserve server settings and bearer-free promotion traffic. Any playback dependency needs separate dependency approval. Never fabricate video events from poster display.

**M4 - Home promotion impressions use a different definition (bug/inconsistency; source-confirmed).**

- Evidence: native `SponsoredSection.tsx:221` defaults dwell to zero and `:222` background pausing to false; the three Home callers accept defaults. Detail callers explicitly set 1000 ms and foreground pausing. Website `SponsoredCarousel.tsx` requires >=50% visibility for one continuous second while document visible.
- Expected/actual: an impression should mean the same exposure on both platforms; native Home can count immediately on measured visibility. Exact screen-detachment/background measurement behavior requires device validation.
- Impact: Android Home/web campaign comparisons can be biased despite deduplication.
- Recommended resolution: approve one measured exposure definition and lifecycle tests. Backend uses 30-minute fixed buckets for impression/video dedup and one-minute click buckets; native local dedup is a 30-minute elapsed window, so boundary behavior can also differ. Do not remove server dedup.

**M5 - Public caches do not fully refresh after agent changes (bug/gap; source-confirmed).**

- Evidence: `mobile/src/features/agent/hooks.ts` invalidates private affected families and property detail/search after listing writes; it omits `['properties','home-featured']`, featured agents/agencies, public-agent/public-agency, and project-independent directory keys. `MarketplaceHome.tsx` and public profile screens reuse those keys. Global query config has no native focus/online bridge.
- Expected/actual: publishing, changing availability, profile photo, or renaming an agency should refresh relevant cached public surfaces; some old public data remains until explicit refetch/remount behavior happens to refresh it.
- Impact: one app can show its own just-edited data inconsistently. Cross-device updates likewise require refresh; there is no real-time cache invalidation channel.
- Recommended resolution: approve explicit affected-key invalidation and a documented foreground/reconnect policy. Test each mutation-to-public-screen path without broad cache clearing that loses private isolation.

**M6 - Agency/profile writes can succeed before a follow-up read makes the operation appear failed (bug; source-confirmed sequence).**

- Evidence: `mobile/src/components/agent/Tools.tsx:22` writes avatar/address then reads profile; `:36` saves shared agency/media then reads `/users/profile` inside the same action. Draft/files clear only after both succeed. `useAgentAction` handles rejection as a failed action and does not distinguish committed write from failed reconciliation.
- Expected/actual: a confirmed write followed by failed profile refresh should report saved data with refresh pending; native reports failure and retains upload input.
- Impact: retry can replay avatar/gallery uploads, append duplicates, or reapply a shared rename. The follow-up read failure is conditional; the unsafe sequencing is confirmed.
- Recommended resolution: retain the confirmed write result, clear only confirmed file progress, and retry profile reconciliation separately. Test successful PATCH plus failed GET and retry. No backend change is required to describe partial success honestly.

**M7 - Image display URL normalization conflicts with exact management identifiers (conditional confirmed contract incompatibility; shared limitation).**

- Evidence: `backend/src/modules/properties/dto/manage-property-images.dto.ts:15` requires absolute HTTP(S) removal URL; image storage can return relative API URLs in development. Web/native response interceptors normalize private-network property-image URLs to relative paths. `properties.service.ts:428` checks reorder strings against saved URLs and `:464` checks exact removal membership; agency retained gallery selections likewise require exact membership. Native `agent/api.ts` deliberately rejects relative removal URLs with a preserved-image explanation.
- Expected/actual: a displayed saved image should remain addressable for supported order/removal; relative removal fails the DTO/client check, and normalized strings can fail exact identity comparisons.
- Impact: local/test-host image management can fail even while display/upload works. Public production absolute URLs that are not rewritten do not necessarily suffer this defect. Ordinary relative URLs already stored can still reorder correctly.
- Recommended resolution: agree an opaque media ID or immutable management identifier/display-URL separation in a reviewed contract plan. Until separately approved, retain the safe limitation; do not guess URL rewrites or modify backend queries.

**M8 - Daily/weekly alerts and email are preferences without matching delivery (confirmed existing backend limitation).**

- Evidence: both platforms expose instant/daily/weekly/off and email preferences. `backend/src/modules/properties/properties.service.ts:2009` selects only INSTANT saved searches for event notifications. Repository source search found no daily/weekly scheduler or email provider/send integration; application manifests contain no such delivery provider.
- Expected/actual: selecting a delivery frequency/channel should have defined delivery behavior; only instant in-app event delivery is present in inspected application code.
- Impact: user expectations exceed implementation across both platforms. External infrastructure was not inspected, so no claim is made about an independently managed service.
- Recommended resolution: product decision and explicit backend/provider approval before implementation; otherwise truthful capability text with approval. Push remains optional and separate. Endpoints: saved searches and buyer preference APIs.

**M9 - Requirement offers ignore the buyer in-app notification preference (bug; existing backend inconsistency).**

- Evidence: `backend/src/modules/requirements/requirements.service.ts:400` writes offer notification directly. `properties.service.ts` and `crm/property-messaging.service.ts:882` read `preferences.notifications.inApp` before their notification creation. Native/web preference UI uses the same stored buyer setting.
- Expected/actual: if `inApp` is intended as the buyer-wide switch presented by clients, it should apply to offer notifications too; offer creation does not check it.
- Impact: notifications can still arrive after opting out. No authentication/ownership bypass is implied.
- Recommended resolution: confirm whether offers are mandatory transactional notices or covered by the switch; approve backend behavior/UI wording accordingly. Add tests for enabled/disabled/missing buyer preferences. No backend change was made.

### Low observations

**L1 - Native Care section labels overstate dedicated view parity (confirmed presentation/workflow difference).**

- Evidence: `CareWorkspace.tsx` uses the same RequestList for dashboard/requests/history/quotations/payments/passport/complaints and loads detail summaries per row. Website `frontend/src/components/care/CareCore.tsx` and `CareRecords.tsx` provide dedicated dashboard/record presentations.
- Expected/actual: those destinations suggest dedicated cross-request summaries/filtering; native mainly offers paginated requests with per-request summaries, and completed filtering for history/passport.
- Impact: narrower information architecture and extra detail requests; payments remain recorded operational data, not a checkout. It does not mean the underlying request actions are missing.
- Recommended resolution: approve presentation scope after correctness fixes; validate aggregate semantics and avoid inventing all-record totals from one page. Backend changes are unnecessary unless additional server aggregates are explicitly requested.

**L2 - Mobile lint is unavailable in the current manifest (confirmed tooling limitation).**

- Evidence: `mobile/package.json` has typecheck but no lint script; no mobile ESLint config was found. `npm.cmd run lint` exited 1 with Missing script: lint.
- Expected/actual: repository instructions ask for lint; the current mobile project cannot execute that check as configured.
- Impact: no lint pass can be claimed. TypeScript/tests are independent checks and passed.
- Recommended resolution: separate tooling/dependency/config approval before adding lint. No installation or auto-fix command was run. This is not a runtime API finding.

## 11. Potential risks requiring further verification

These are not additional confirmed production incidents.

| Risk | Evidence / expected versus possible actual / impact | Verification and recommended response |
| --- | --- | --- |
| R1: native picker/foreground transition | Care unmount condition H4 and `PhotoUpload.tsx` use asynchronous library picker. Expected selection returns to the same draft; OS-specific inactive events may destroy its owner/callback state | Device lifecycle test only after approval. Correct H4 first; test cancellation, denied selection, unknown file size, and resume during upload. |
| R2: private image memory/decoder behavior | Arraybuffer plus JS base64/data URI per mounted private image, up to many large photos. Expected usable private gallery; possible memory pressure/decoder failure on small devices | Measure memory, concurrent requests and cleanup on real device after approval; consider approved lazy/bounded image rendering. No disk cache leak was demonstrated. |
| R3: reconnect and background recovery | No native online/focus manager integration or offline mutation queue; feature-specific polling. Expected eventual refresh; some screens may remain stale/offline until manual action | Network-loss/resume matrix across public search, buyer counts, notification feeds, agent draft and Care. Preserve retry safety; do not add automatic write replay. |
| R4: campaign eligibility at tracking time | Serving checks ACTIVE dates/placement/device targeting; `promotions.service.ts:472` tracking checks active status/assigned placement but not the full serve date/device/placement-enabled predicate. Native promotion cache staleTime is five minutes | Test scheduled end, disabled placement, pause and cached creative with fake clock/repository doubles. Determine metric policy before any backend change; stale cached display may generate post-window events. |
| R5: deployment origins and connectivity | Native share origin fixed in contact helper; API base comes from source policy and public build environment; website may proxy to a different API | Verify intended website/API/media origins without exposing secret values. No remote environment or live host was checked; no assertion that current production uses the wrong host. |
| R6: effective Android permissions and external handlers | Source uses image-library picker, linking, network/media; app config does not supply an explicit full permissions manifest | Review generated release manifest/permissions and package identity only in separately approved build work. Source cannot prove actual permission prompts, dialer/WhatsApp/PDF handlers, URI grants, or cold-start links. |
| R7: legacy/malformed records and concurrent writes | Native normalization differs by module; server has list caps and optimistic Care revisions; backend contract tests were not executed against a database | Use dedicated synthetic fixtures for unavailable properties, old offers, withdrawn assignments, missing metadata, upper/lower IDs and conflict responses. Never use production accounts/data. |

**R4 - Promotion event eligibility needs an explicit policy/test.** `backend/src/modules/promotions/promotions.service.ts:472` checks campaign ACTIVE status and placement membership when accepting events, while serving additionally checks placement enablement, schedule and device/targeting context. Expected behavior for delayed exposure/click events must be defined; actual event validation does not repeat all serving checks. Cached creatives can outlive a serving change (native promotion staleTime is five minutes). Impact may include events for a campaign that would no longer be served. Verify with isolated service tests and agree allowed late-event semantics before proposing a separately approved backend change. No deployed analytics distortion was measured.

**R5 - Browser account-switch races remain unverified.** `frontend/src/components/buyer/BuyerAccessGuard.tsx` and `frontend/src/components/care/CareAccessGate.tsx` apply asynchronous profile results to local access state without a request-generation check; `AgentAccessGuard.tsx` listens for auth/storage changes but likewise needs stale-result testing. Expected behavior is immediate removal/re-verification of old-account UI during local/cross-tab switching. Possible stale presentation is not equivalent to backend access to another account: protected requests still enforce token/ownership. Test delayed guards, existing component data and private image object URLs across auth/storage events before treating browser isolation as fully verified. No browser exploit or live account test was performed.

## 12. Configuration and release boundaries

- `mobile/app.json`: Expo SDK version comes from `package.json` (~58); configured Android package is `com.gharsafar.app`, scheme is `gharsafar`, app version 1.0.0. No APK, manifest generation or device inspection was performed.
- `mobile/eas.json` currently defines internal APK test profiles for emulator and physical phone. There is no explicit production profile in that file. This is a release prerequisite, not proof that an installed production binary is misconfigured.
- Emulator test profile uses the emulator host alias and port 5100. Physical-phone profile uses one explicitly allowlisted LAN endpoint. Backend source default port is 5000; actual test server port must be verified when testing. No running server/config value was inspected, so an active port mismatch is not claimed.
- Required native public variable: `EXPO_PUBLIC_API_BASE_URL`, validated as credential-free absolute HTTP(S), exact `/api/v1` path, no query/fragment. Conditional `EXPO_PUBLIC_ALLOW_LOCAL_HTTP_API` is restricted by `test-api-policy.json`, build profile identity and exact test URL. `app.config.ts` only enables Android cleartext for those test profiles; other release paths require HTTPS. Runtime and build policy tests passed.
- Website `NEXT_PUBLIC_API_BASE_URL` can be relative `/api/v1`; `API_PROXY_TARGET` is required for that production proxy and validated as HTTPS. `frontend/next.config.ts` supplies the rewrite and public direct media-upload base. These are different transports to the same intended API, not evidence of shared deployed infrastructure.
- Backend configuration requires its signing/database/runtime settings; this audit inspected references, never their values. Actual remote environment, CORS allowlist, TLS certificate, storage mount durability, uploaded data, signing, update policy and store release settings remain unverified.
- No environment values were copied into this report. Test endpoint identities described here are source-controlled policy concepts, not secret inspection. No environment/config/package file was changed.

## 13. Existing limitations that are not new regressions

- Admin is website-only; technician account provisioning, dispatch/assignment, quotation authoring, payment recording and operational moderation remain admin duties.
- Access-token-only sessions, no refresh/revocation API, no push provider, and no guaranteed real-time/offline send delivery are existing boundaries.
- Latest-100 notification feeds, capped buyer inbox/agent requirements, unpaginated own listings/directories, and bounded recommendation previews are server contracts. Android cannot honestly offer deeper pagination without an approved backend contract.
- Daily/weekly/email preference options do not establish delivery. Generic and buyer notification collections cannot be merged by adding their counts.
- Public maintenance marketing pages, complete native PDF/video playback, and receiving private entrance links natively are not completed native capabilities.
- Customer payments are recorded payments shown from the existing operational API; no online payment flow is implemented or proposed here.
- Relative/private-host image management limitations affect the shared source contract. Do not describe all images or all production uploads as broken.
- Existing Home popular-location counts come from a small discovery subset, not a city total. Recommendation previews and native mobile layout may legitimately differ from desktop website layout.

## 14. Recommended Phase 6 breakdown - proposals only

| Proposed work package | Scope and prerequisite | Acceptance evidence |
| --- | --- | --- |
| 6B: Session integrity | Explicit approval for protected auth/client/completion files; H1/H2. Preserve current guards and server contracts | Deterministic A-to-B/logout races at every await; old 401/profile checks cannot change new session; all prior tests intact. |
| 6C: Native correctness | H3/H4/M1/M6; separately approve affected files. Read-only wire/lifecycle repros become new regression tests | Real envelope succeeds; all Care drafts/recovery state survive background; category preserved; committed upload not replayed on failed read. |
| 6D: Navigation integration | Approved canonical URL matrix, auth return flow, browser fallback and config/protected-entry scope; H5/M2 | Cold/warm/internal/public/private/wrong-role/expired-session link cases; current-session mapping without accepting forged session markers. |
| 6E: Cache/reliability | Agreed freshness/reconnect policy; M5 and R2/R3; no automatic write replay | Correct public/private invalidation; bounded media loading; safe ambiguity/retry/conflict cases across app lifecycle. |
| 6F: Promotions parity | Product approval for missing placement/video and metric definition; M3/M4/R4. Dependency approval if playback added | Server interval/max respected; no poster video events; uniform exposure rules, dedup boundaries and schedule/pause tests. |
| Separate backend decisions | M7/M8/M9 require reviewed API/behavior/provider plan and explicit backend approval | Contract compatibility and migration impact reviewed before implementation; preference/channel behavior documented and tested. |
| Release verification gate | Later explicit approval for production config/build/device work; R5/R6 | HTTPS endpoints, source-to-build provenance, actual manifest/permissions, signing, deep links and device reliability verified. No release readiness inferred from unit tests. |

Dependencies: preserve exact Phase 0-5 baselines and approved adapter/hash changes; approve concrete protected-file edits separately; use only dedicated synthetic accounts/test database for any later integration work; confirm origin ownership and link association before release configuration; decide supported notification channels and mandatory transactional notices before provider/backend scope. None of these work packages has been started.

## 15. Test coverage gaps

Current tests cover substantial native normalization, feature session isolation, message deduplication, navigation validation, storage failure handling, DTO-compatible payloads and protected-file hashes. However, mocks/source assertions can preserve an incorrect wire assumption, as H3 demonstrates.

Priority additions after approval:

1. Actual interceptor-envelope-to-client tests for every paginated shape, especially `/properties` versus Care `{items,...}`; assert status/error envelopes and raw media routes separately.
2. Foundational session late profile/setUser/401 races, completion unmount, storage latency and account switching; existing feature-wrapper isolation tests are not sufficient.
3. React lifecycle/AppState/focus tests for Care drafts, mutation progress, picker return, private media and expired/inactive technician access; do not merely assert an AppState listener exists.
4. Cross-client synthetic workflows: save/search, publish/edit property, notification read on one client then refresh another, inquiry/message read receipts, accepted offer conversation, quote approval, assignment/withdrawal and customer completion confirmation.
5. Partial multipart success, failed profile reconciliation, lost create/upload response, explicit retry without duplicate side effects, exact media identity/order/removal, limits/type/signature rejection and revision 409 refresh.
6. Canonical property/agency URLs and every buyer/agent/Care/technician destination, malformed/unknown IDs and role-denied links; browser fallback, restoration and private fragment privacy.
7. Promotion six-placement coverage, true video behavior, one-second visibility, foreground/focus, fixed-window dedup boundaries, date/device targeting and cached expired campaigns.
8. Offline/timeout/reconnect/background scenarios; distinguish read retries from non-idempotent writes. Validate no guessed counts or false success banners.
9. Native device memory and permission/external-handler tests at the later approved gate. Existing Node tests and no-emit TypeScript cannot validate the Android runtime or network environment.

Do not weaken, skip, replace, or update protected assertions merely to make a new behavior pass. Report any required approved baseline update separately.

## 16. Checks actually run and audit preservation

| Check | Result |
| --- | --- |
| Complete existing mobile suite | `node --test` with all 16 `test/*.test.cjs` files, explicitly enumerated by `rg --files`: **270 passed, 0 failed/skipped/cancelled/todo**. Existing protected-file tests ran as part of the suite. No test file/assertion/fixture changed. |
| Mobile TypeScript | `npm.cmd run typecheck` -> `tsc --noEmit`: passed, exit 0. Initial `npm` PowerShell shim was blocked by execution policy; using the installed `.cmd` entry worked without policy changes. |
| Mobile lint | `npm.cmd run lint`: unavailable, exit 1 (Missing script: lint). No dependency/config installation or auto-fix attempted. |
| Read-only reproductions | Three probes loaded real TypeScript in memory with fake transport/storage: agency envelope throws; old setUser replaces B with A; unbound profile 401 signs out B. All observed expected defect signatures; no files/accounts/live requests created. |
| Website/backend validation | Source/controllers/DTO/services inspected. Their test suites/typechecks/builds were not run; no application-wide correctness claim. |
| Preservation | Final SHA-256 inventory comparison, tracked/staged Git diff checks, untracked-file inspection and report whitespace checks are recorded in the final verification section below. |

Only this new report is authorized output. No implementation, source/test/config/dependency/environment/database changes, build/device testing, deployment, staging/commit, or Phase 6 implementation is authorized or performed. Stop for user review and explicit approval of the next concrete scope.

## 17. Exact files inspected

The appendix below records full-file and targeted source inspections. Directory/file-name searches were also used to establish route inventories and absence of schedulers/providers/focus bridges; listing a path from a search alone was not treated as a full review.

200 repository files received full or targeted source inspection. The following 16 test files were executed; their harnesses/assertions also received targeted inspection where relevant. The protected fixture was consumed by the unchanged integrity tests.

### Repository instructions

```text
AGENTS.md
mobile/AGENTS.md
```

### Android

```text
mobile/app.config.ts
mobile/app.json
mobile/eas.json
mobile/package.json
mobile/src/app/_layout.tsx
mobile/src/app/agencies/profile.tsx
mobile/src/app/agent-register.tsx
mobile/src/app/agent/profile-completion.tsx
mobile/src/app/agents/[id].tsx
mobile/src/app/buyer/index.tsx
mobile/src/app/care/index.tsx
mobile/src/app/index.tsx
mobile/src/app/projects/[slug].tsx
mobile/src/app/projects/index.tsx
mobile/src/app/properties.tsx
mobile/src/app/property/[id].tsx
mobile/src/app/technician/index.tsx
mobile/src/components/agent/AgentWorkspace.tsx
mobile/src/components/agent/Listings.tsx
mobile/src/components/agent/Media.tsx
mobile/src/components/agent/Messaging.tsx
mobile/src/components/agent/Tools.tsx
mobile/src/components/buyer/BuyerDashboard.tsx
mobile/src/components/buyer/BuyerNotificationEntry.tsx
mobile/src/components/buyer/BuyerNotifications.tsx
mobile/src/components/buyer/BuyerProfileScreen.tsx
mobile/src/components/buyer/BuyerRequirements.tsx
mobile/src/components/marketplace/HomeHero.tsx
mobile/src/components/marketplace/HomeSections.tsx
mobile/src/components/marketplace/MarketplaceHome.tsx
mobile/src/components/marketplace/SiteFooter.tsx
mobile/src/components/promotions/SponsoredSection.tsx
mobile/src/components/property-care/CareNotifications.tsx
mobile/src/components/property-care/CareWorkspace.tsx
mobile/src/components/property-care/PhotoUpload.tsx
mobile/src/components/property-care/PrivateMaintenanceImage.tsx
mobile/src/components/property-care/RequestDetail.tsx
mobile/src/components/property-care/RequestEditor.tsx
mobile/src/components/technician/TechnicianWorkspace.tsx
mobile/src/config/env.ts
mobile/src/features/agent/api.ts
mobile/src/features/agent/hooks.ts
mobile/src/features/agent/listing-form.ts
mobile/src/features/agent/session.ts
mobile/src/features/auth/api.ts
mobile/src/features/auth/roles.ts
mobile/src/features/auth/session-store.ts
mobile/src/features/buyer/api.ts
mobile/src/features/buyer/messaging-api.ts
mobile/src/features/buyer/messaging-queries.ts
mobile/src/features/buyer/notifications-api.ts
mobile/src/features/buyer/notifications-queries.ts
mobile/src/features/buyer/notifications.ts
mobile/src/features/buyer/queries.ts
mobile/src/features/buyer/requirements-api.ts
mobile/src/features/buyer/routes.ts
mobile/src/features/buyer/saved-api.ts
mobile/src/features/buyer/saved-search.ts
mobile/src/features/buyer/search-prefill.ts
mobile/src/features/buyer/session.ts
mobile/src/features/buyer/use-messaging-active.ts
mobile/src/features/buyer/use-notifications-active.ts
mobile/src/features/marketplace/api.ts
mobile/src/features/marketplace/later.ts
mobile/src/features/marketplace/routes.ts
mobile/src/features/marketplace/search.ts
mobile/src/features/promotions/api.ts
mobile/src/features/promotions/impression-policy.ts
mobile/src/features/promotions/public-client.ts
mobile/src/features/promotions/types.ts
mobile/src/features/property-care/api.ts
mobile/src/features/property-care/hooks.ts
mobile/src/features/property-care/private-image.ts
mobile/src/features/property-care/session.ts
mobile/src/features/property-care/validation.ts
mobile/src/features/property-conversations/api.ts
mobile/src/features/property-details/analytics.ts
mobile/src/features/property-details/contact-actions.ts
mobile/src/features/property-reports/api.ts
mobile/src/features/public-interactions/client.ts
mobile/src/lib/api-client.ts
mobile/src/lib/media-url.ts
mobile/src/lib/query-client.ts
mobile/src/lib/secure-storage.ts
mobile/test-api-policy.json
mobile/tsconfig.json
```

### Website

```text
frontend/next.config.ts
frontend/package.json
frontend/src/app/(dashboard)/agent/add-property/page.tsx
frontend/src/app/(dashboard)/agent/ads/page.tsx
frontend/src/app/(dashboard)/agent/calls/page.tsx
frontend/src/app/(dashboard)/agent/layout.tsx
frontend/src/app/(dashboard)/agent/listings/[id]/edit/page.tsx
frontend/src/app/(dashboard)/agent/requirements/page.tsx
frontend/src/app/(public)/agencies/[slug]/page.tsx
frontend/src/app/(public)/properties/properties-client.tsx
frontend/src/app/(public)/property/[id]/page.tsx
frontend/src/app/(public)/shared-location/page.tsx
frontend/src/app/care/layout.tsx
frontend/src/app/care/new/page.tsx
frontend/src/components/analytics/GoogleAnalytics.tsx
frontend/src/components/buyer/BuyerAccessGuard.tsx
frontend/src/components/buyer/BuyerDashboard.tsx
frontend/src/components/buyer/BuyerNotifications.tsx
frontend/src/components/buyer/BuyerProfileSettings.tsx
frontend/src/components/buyer/BuyerSavedSearches.tsx
frontend/src/components/care/CareAccessGate.tsx
frontend/src/components/care/CareCore.tsx
frontend/src/components/care/CareRecords.tsx
frontend/src/components/crm/AddPropertyForm.tsx
frontend/src/components/crm/AgentAccessGuard.tsx
frontend/src/components/crm/AgentDashboardDataLoader.tsx
frontend/src/components/crm/AgentRequirementsManager.tsx
frontend/src/components/crm/AgentTopBar.tsx
frontend/src/components/crm/LiveAgentAnalytics.tsx
frontend/src/components/crm/PropertyConversationsInbox.tsx
frontend/src/components/maintenance/MaintenanceLandingPage.tsx
frontend/src/components/maintenance/MaintenanceShared.tsx
frontend/src/components/maintenance/customer/CustomerMaintenanceRequestForm.tsx
frontend/src/components/marketplace/DesktopMarketplace.tsx
frontend/src/components/marketplace/FeaturedDirectory.tsx
frontend/src/components/marketplace/MobileMarketplace.tsx
frontend/src/components/promotions/SponsoredCarousel.tsx
frontend/src/components/promotions/SponsoredSlot.tsx
frontend/src/components/technician/TechnicianDashboard.tsx
frontend/src/components/technician/TechnicianJobDetail.tsx
frontend/src/components/technician/TechnicianWorkspace.tsx
frontend/src/lib/agent-lead-data.ts
frontend/src/lib/agent-session-data.ts
frontend/src/lib/agent-store.ts
frontend/src/lib/api-client.ts
frontend/src/lib/maintenance.ts
frontend/src/lib/promotions.ts
frontend/src/lib/property-care-services.ts
frontend/src/lib/public-directory.ts
frontend/src/lib/public-properties.ts
frontend/src/lib/requirements.ts
```

### Backend

```text
backend/package.json
backend/src/app.module.ts
backend/src/common/filters/http-exception.filter.ts
backend/src/common/guards/roles.guard.ts
backend/src/common/interceptors/transform.interceptor.ts
backend/src/config/configuration.ts
backend/src/main.ts
backend/src/modules/admin/dto/user-report.dto.ts
backend/src/modules/admin/public-reports.controller.ts
backend/src/modules/agencies/agencies.controller.ts
backend/src/modules/agencies/agencies.service.ts
backend/src/modules/auth/auth.controller.ts
backend/src/modules/auth/auth.module.ts
backend/src/modules/auth/auth.service.ts
backend/src/modules/auth/dto/register.dto.ts
backend/src/modules/auth/strategies/jwt.strategy.ts
backend/src/modules/buyer/buyer-search.utils.ts
backend/src/modules/buyer/buyer.controller.ts
backend/src/modules/buyer/buyer.service.ts
backend/src/modules/buyer/dto/create-buyer-inquiry.dto.ts
backend/src/modules/buyer/dto/create-saved-search.dto.ts
backend/src/modules/buyer/schemas/buyer-notification.schema.ts
backend/src/modules/crm/crm.controller.ts
backend/src/modules/crm/dto/create-lead.dto.ts
backend/src/modules/crm/dto/create-visitor-session.dto.ts
backend/src/modules/crm/dto/send-property-message.dto.ts
backend/src/modules/crm/dto/start-conversation.dto.ts
backend/src/modules/crm/property-messaging.controller.ts
backend/src/modules/crm/property-messaging.service.ts
backend/src/modules/maintenance/active-technician.guard.ts
backend/src/modules/maintenance/admin-maintenance.controller.ts
backend/src/modules/maintenance/customer-maintenance.controller.ts
backend/src/modules/maintenance/dto/maintenance.dto.ts
backend/src/modules/maintenance/maintenance-image-storage.service.ts
backend/src/modules/maintenance/maintenance.constants.ts
backend/src/modules/maintenance/maintenance.service.ts
backend/src/modules/maintenance/technician-jobs.controller.ts
backend/src/modules/notifications/notifications.controller.ts
backend/src/modules/notifications/notifications.service.ts
backend/src/modules/projects/project-document-storage.service.ts
backend/src/modules/projects/projects.controller.ts
backend/src/modules/projects/projects.service.ts
backend/src/modules/promotions/promotions.controller.ts
backend/src/modules/promotions/promotions.service.ts
backend/src/modules/properties/dto/create-property.dto.ts
backend/src/modules/properties/dto/manage-property-images.dto.ts
backend/src/modules/properties/dto/manage-property-location.dto.ts
backend/src/modules/properties/dto/query-property.dto.ts
backend/src/modules/properties/properties.controller.ts
backend/src/modules/properties/properties.service.ts
backend/src/modules/properties/property-image-storage.service.ts
backend/src/modules/requirements/admin-requirements.controller.ts
backend/src/modules/requirements/agent-requirements.controller.ts
backend/src/modules/requirements/buyer-requirements.controller.ts
backend/src/modules/requirements/dto/create-requirement-offer.dto.ts
backend/src/modules/requirements/dto/create-requirement.dto.ts
backend/src/modules/requirements/dto/update-requirement.dto.ts
backend/src/modules/requirements/requirements.service.ts
backend/src/modules/requirements/verified-agent.guard.ts
backend/src/modules/users/users.controller.ts
backend/src/modules/users/users.service.ts
```

### Executed test files and integrity fixture

```text
mobile/test/baseline-stabilization.test.cjs
mobile/test/phase-1-corrections.test.cjs
mobile/test/phase-1-discovery.test.cjs
mobile/test/phase-2-contact-analytics.test.cjs
mobile/test/phase-2-property-detail-promotions.test.cjs
mobile/test/phase-2-property-details.test.cjs
mobile/test/phase-2-property-reporting.test.cjs
mobile/test/phase-2-similar-properties.test.cjs
mobile/test/phase-2-visitor-chat.test.cjs
mobile/test/phase-3b-buyer.test.cjs
mobile/test/phase-3c-buyer.test.cjs
mobile/test/phase-3d-buyer.test.cjs
mobile/test/phase-3e-buyer.test.cjs
mobile/test/phase-3f-buyer.test.cjs
mobile/test/phase-4-agent.test.cjs
mobile/test/phase-5-care.test.cjs
mobile/test/fixtures/phase-4-protected.json
```

## 18. Final verification

Expanded Git inspection lists 217 untracked files: 216 pre-existing mobile files and this report. The pre-existing `mobile/.env.example` is excluded from the hash inventory's environment-file pattern; only its filesystem timestamps were checked, confirming it predates the audit. Its contents were not opened or changed. No other untracked path beyond the initial file inventory was newly produced.

- Matching the initial inventory scope, **all 736 pre-existing files retain their SHA-256 hashes**; none is missing. The current inventory has 737 files, with the sole addition `mobile/PHASE_6_INTEGRATION_AUDIT.md`. Ignored runtime/generated files were excluded consistently from this comparison; a broader scan was not treated as evidence of newly created files.
- `git diff --name-only`, `git diff --cached --name-only`, and both diff statistics are empty. `git diff --check` and `git diff --cached --check` passed. Git status remains `?? mobile/` because that directory was already untracked; an explicit untracked-file check confirms the new report is untracked. No staging or commit occurred.
- The report passed an explicit trailing-whitespace/final-newline check and Markdown table-column check, covering the new untracked file that ordinary tracked-file diff checks do not inspect.
- Existing Phase 0-5 source, tests, protected fixtures and approved Care/Technician entry replacements are unchanged. The complete existing mobile suite passed 270/270, including the existing integrity assertions. No assertion was weakened and no test was skipped.
- No backend/website source changes, database operations, environment-file edits, dependency installation, build, generated-project write, device test or deployment was performed. No active server was stopped.
- This report is the only file created by the audit. Phase 6 implementation has not begun. The next step requires user review and explicit approval of a concrete scope.


