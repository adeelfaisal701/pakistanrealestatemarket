# Phase 4: Agent Dashboard and Business Tools — pre-implementation audit

Date: 2026-11-19. Status: source audit complete; implementation has not started.

This report records current repository behavior before Phase 4 implementation. It is not an implementation or device-verification report. All API paths below are relative to the confirmed `/api/v1` prefix in `backend/src/main.ts`. No live account, database, upload, or production requests were made.

## 1. Scope and source inventory

The repository has separate `frontend/`, `backend/`, and `mobile/` applications. The initial Git status was `?? mobile/`; existing mobile work is untracked and must be preserved file by file. Root and mobile `AGENTS.md` instructions were read. No existing source, test, manifest, configuration, or generated file was edited during this audit.

Website sources inspected:

- `frontend/src/app/(dashboard)/agent/layout.tsx`, `page.tsx`, and pages under `ads`, `listings`, `listings/[id]/edit`, `add-property`, `leads`, `calls`, `agency-profile`, and `requirements`.
- Agent access guard, sidebar/top bar, identity hooks/helpers, store hydration and account data loader.
- `frontend/src/components/crm/LiveAgentAnalytics.tsx`, `AgentDashboardWidgets.tsx`, listing creation/media/feature controls, lead pipeline/modals, `AutoMatchDrawer.tsx`, WhatsApp sharing, conversation inbox, exact-location sharing, and agency/requirement managers.
- `frontend/src/lib/requirements.ts`, agent identity, dashboard options, API client, CRM types and related helpers.

Backend sources inspected:

- Module registration, global API prefix, validation/response conventions, JWT strategy, JWT/role guards, and current user roles/profile-completion rules.
- `backend/src/modules/properties/`: controller, service, DTOs, property/advertisement schemas, image-storage service, analytics and location-sharing behavior.
- `backend/src/modules/users/`: own-profile read, agent-profile completion/update, DTO, user schema and public directory behavior.
- `backend/src/modules/agencies/`: controller, service, update DTO and agency schema.
- `backend/src/modules/crm/`: CRM and property-messaging controllers/services, lead/conversation/message schemas and DTOs.
- `backend/src/modules/requirements/`: agent controller, verified-agent guard, offer DTO, service and relevant requirement/offer schemas.
- `backend/src/modules/promotions/`: public promotion display versus admin-only campaign management.

Mobile sources inspected:

- `mobile/package.json`, TypeScript configuration, root layout/role routing, agent sign-in/registration/profile completion, and agent index placeholder.
- Shared Axios client, media/URL utilities, SecureStore/session lifecycle, query client, and existing account-scoped buyer query/mutation patterns.
- Native field/select/button/query-state/image/property-detail/message components and existing Phase 1–3 tests.

Installed mobile versions are Expo `~58.0.25`, React Native `0.88.1`, React `19.3.0`, Expo Router `~58.0.31`, TanStack Query `^5.107.1`, Axios `^1.20.0`, and Zustand `^5.1.0`. `expo-image-picker` is already installed. No dependency changes are needed for the proposed scope.

The mobile instructions require consulting SDK-specific documentation before Expo/React Native changes. The [SDK 58 reference](https://docs.expo.dev/versions/v58.0.0/), [SDK 58 ImagePicker documentation](https://docs.expo.dev/versions/v58.0.0/sdk/imagepicker/), and [Expo documentation index](https://docs.expo.dev/llms.txt) were consulted. Relevant routing/native API pages must also be checked when implementation begins.

## 2. Website feature inventory and mobile parity

| Website area | Actual supported workflow | Existing native state | Phase 4 scope |
| --- | --- | --- | --- |
| Dashboard | Identity, 1/7/30-day ad views/reach/call-click/WhatsApp-click analytics, daily performance, per-property performance, recent listings, recent leads, quick actions | Agent placeholder only | Native overview with independently loaded sections; no fabricated revenue or conversion statistics |
| Agent account | View identity/contact/agency data; upload avatar and set office address through agent-profile endpoint | Sign-in, role routing and initial profile completion exist | Account view and supported avatar/address editing; other personal fields remain read-only |
| My listings | Own collection, search, status/type/purpose filters, newest/oldest/price sorting, status/context, open public detail/edit/share | Public discovery and property detail exist; no agent manager | Full owner collection and management controls; local filtering/sorting because collection API is unpaginated |
| Add/edit listing | Inventory or advertised creation, all specifications/amenities, editing, image management | No agent editor | Full supported form and resumable media operations |
| Listing lifecycle | Inventory statuses, advertise existing inventory, archive/restore, advertisement pause/end/resume | None | Preserve separate inventory, publication, advertisement and archive states |
| My Ads | Own per-property advertisements, status filters/actions, selected-period property performance | Public sponsored displays exist, but no private agent ad manager | Property advertisement management; keep public campaigns distinct |
| Leads | Pipeline, quick add, local search/type/purpose filters, status changes, listing associations, call/WhatsApp actions | Buyer inquiries exist; no agent CRM | Agent-specific collection/create/status controls, associated conversation access, supported contact actions |
| Inventory matching/pitch | Client-side society/type ranking of owned inventory; editable WhatsApp pitch draft and copy/share | None | Preserve heuristic ranking and user-reviewed handoff; no automatic message delivery or invented matching API |
| Calls & Messages | Search active conversations, listing/buyer/visitor context, paged message history, replies, read effects/unread badge | Buyer and anonymous visitor messaging exist | Agent endpoints and agent sender presentation; retain existing buyer/visitor components unchanged |
| Agency Profile | Edit shared agency identity/contact/office fields, logo, cover and gallery; team association management; public agency listings | None | Include shared profile, media, associated agents and paginated public agency listings |
| Client Requirements | Verified-agent requirement browsing, ranked eligible listings, submit one offer, own-offer history and accepted conversation links | Buyer requirements/offers exist | Agent-specific requirement/offer workflow and verified-agent access/error state |
| Exact location | Privately store entrance coordinates/address, create recipient-bound expiring buyer link, inspect/revoke shares, reviewed share handoff | No agent tool | Owner-only management; no exact coordinates in public listing payloads |
| Navigation/logout | Dashboard, My Ads, Leads, Calls & Messages, Listings, Agency Profile, Client Requirements; account identity and sign-out | Existing protected `/agent` route with placeholder, guarded profile completion, logout | Native navigation inside existing protected route; Android back and validated view parameters |
| Agent notifications | Website explicitly says agent notifications are not available | Buyer real-estate notifications exist | Do not substitute buyer notifications or invent agent notification endpoints |
| Sponsored campaign creation/settings | Admin-only campaign management | Public promotion displays exist | Preserve admin-only restriction; no native admin, payment or subscription manager |

The website's "Calls & Messages" page is a property conversation inbox, not a backend call-history/telephony system. Call-click analytics count clicks, not answered calls. Inventory matching in `AutoMatchDrawer` uses society/type fit, starts from a baseline score, and is a UI heuristic; its percentage is not a server-generated probability or verification guarantee.

## 3. API envelope, authorization and ownership

- Existing Axios uses the configured absolute API base, bearer token retrieval from SecureStore, 15-second default timeout, `{ success, statusCode, data, ... }` response envelope, standard error extraction and existing 401 revalidation. Reuse it unchanged.
- JWT authentication re-reads the user and account state; backend role checks remain authoritative. Agent business routes generally require a completed agent profile. Some property/CRM controllers also permit admins on the website; native admins remain excluded by the existing session and root route guards.
- Manager property reads/writes check ownership (or backend admin authority). Another agent's manager record is unavailable. Advertisement status writes check the advertisement owner. CRM list/status writes use the authenticated agent ID. Agent conversation reads and sends check the owning agent.
- Requirement access has a stricter `VerifiedAgentGuard`: completed profile, agent role, `isVerified === true`, verified verification status when present, and active account status when present. Do not apply this extra requirement to unrelated agent tools.
- Agency management requires an active agent associated with the agency. There is no separate agency-owner role to invent. Agency edits are shared changes, including renaming the agency for associated agents.
- Object ID route/body parameters must use the existing backend validation. Agent/buyer identifiers must never be accepted as authority from a view parameter or hidden form field.

## 4. Identity and agency API contracts

| Method/path | Input | Confirmed response/behavior |
| --- | --- | --- |
| `GET /users/profile` | No body | Own user document without password hash; identity, role, avatar, agency/contact/account and verification information where present |
| `PATCH /users/agent/profile` | Multipart `agencyAddress` and optional `avatar` | Updated user; server enforces agent role; office address required, nonblank, max 500; avatar JPEG/PNG/WebP, at most one file, 10 MiB |
| `GET /agencies/manage/profile` | No body | Managed shared agency fields, logo/cover/gallery URLs, public agent records and `agentCount` |
| `PATCH /agencies/manage/profile` | Multipart supported text fields, optional `logo`/`cover`/`gallery`, optional JSON-string `galleryUrls` | Updated shared agency profile; retain unchanged omitted values |
| `DELETE /agencies/manage/agents/:id` | No body | `{ agencyName, normalizedName, agentCount, removedAgentId }`; removes agency association, not the user; cannot remove oneself or another agency's agent |
| `GET /agencies/public?name=...` | Agency name | Public agency profile; no private management permission |
| `GET /properties` | `agencyName`, `page`, `limit`, `sortBy` | Existing public property collection; website agency profile uses limit 6 and newest sort; this is agency-wide public discovery, not the private own-listing endpoint |

Agency text validation: `name` nonblank/max 120; `description` 2000; `agencyType` 100; `officeAddress` 500; `city` 100; `phone` 32; `email` valid/max 254 or an empty clearing value; `website` absolute HTTP(S)/max 2048 or an empty clearing value. Media fields allow one logo, one cover, up to 20 gallery files, at most 22 files per request, each JPEG/PNG/WebP and at most 10 MiB. Retained gallery URLs must already belong to the current gallery; retained plus new images cannot exceed 20. Gallery removal uses retained `galleryUrls`, not an invented delete-media route. Logo/cover replacement is supported; no dedicated clear/delete operation was found.

There is no general agent self-service name/email/phone/password update endpoint. Do not send those fields to agent-profile completion or reuse buyer-profile update APIs. Verification details can be displayed as returned, without adding a verification application/review workflow.

## 5. Listing API contracts and form validation

| Method/path | Input | Confirmed response/behavior |
| --- | --- | --- |
| `GET /properties/agent/my-listings` | No pagination/filter query contract | Complete own array sorted by creation descending; includes owner status/archive context and advertisement status/ID/notes |
| `GET /properties/manage/:id` | Owner property ID | Manager view in any status, including moderation notes; non-owner cannot manage it |
| `POST /properties` | `CreatePropertyDto` JSON | Created property; authenticated caller supplies ownership on server |
| `PUT /properties/:id` | Full `CreatePropertyDto` JSON, omit `images` | Updated property; image changes must use image endpoints; `submissionMode` is ignored on update; changed prices can trigger existing buyer notifications |
| `PATCH /properties/:id/inventory-status` | `{ status }` | Supported statuses `available`, `sold`, `rented`, `reserved`, `unavailable`; preserve server side effects |
| `POST /properties/:id/advertisement` | No body | Existing or newly submitted advertisement; particular-state review behavior below |
| `DELETE /properties/:id` | `{ confirmation: 'ARCHIVE PROPERTY' }` | `{ archived: true, propertyId }`; soft archive, not hard deletion |
| `PATCH /properties/:id/archive` | `{ confirmation: 'RESTORE PROPERTY' }` | `{ archived: false, propertyId }`; restores active inventory association, not automatic republication |

Property status values in the current schema are `draft`, `pending_approval`, `published`, `sold`, `rejected`, `available`, `reserved`, `rented`, `unavailable`, and `removed`. They are distinct from advertisement status and the `agentArchived` flag; the native form must not expose arbitrary writes to these values.

**Publication distinction:** creating with `submissionMode: 'advertise'` (or omitting that field) directly creates a published property and published advertisement with approval/publication timestamps. No new mandatory admin-review step may be added. Creating with `submissionMode: 'inventory'` creates available inventory without an advertisement. Later `POST /properties/:id/advertisement` returns an already published/pending-review advertisement unchanged, or submits an eligible existing inventory property to `pending_review` and sets its property status to `pending_approval`. That particular existing-inventory path does require the backend's current review process. The website add-property page contains a stale admin-review banner; the actual creation service is authoritative.

Changing inventory away from available ends its advertisement and revokes active location shares. Returning to available does not automatically republish an ended advertisement. Archive preserves listing/images, lead/message associations, saved references and analytics, ends pending/published/paused advertisements and revokes location shares. Restore clears archive metadata and does not resume the advertisement. Native confirmation text must describe these actual consequences instead of calling archive a permanent delete.

Create/update fields:

- Required `title` nonempty/max 200, `description` nonempty/max 5000.
- `purpose`: `Sale` or `Rent`.
- `propertyType`: `House`, `Flat`, `Upper Portion`, `Lower Portion`, `Plot`, `Commercial`.
- `price`: positive number in PKR, at most 1,000,000,000,000. `areaSize`: positive number, at most 10,000,000. `areaUnit`: `Marla`, `Kanal`, `SqFt`, `SqYd`.
- `location`: required `city` and `area`, each nonempty/max 100. Exact coordinates/address belong to the separate private-location API.
- Optional `submissionMode`: `inventory` or `advertise` on creation. No arbitrary status, moderation, ownership or verification fields.
- Optional `features`: integer counts `bedrooms`, `bathrooms`, `parkingSpaces`, each 0–50; booleans `servantQuarter`, `furnished`, `electricityMeter`, `gasConnection`, `waterSupply`; grouped amenities below.
- Optional create-only external `images`: at most 10 HTTPS URLs, each max 2048. The native upload workflow should use the managed image endpoints instead.

Feature groups must preserve the exact backend-approved keys, counts and existing selections when editing:

| Group | Allowed keys/values |
| --- | --- |
| `rooms` (integer counts 0–50) | `attachedBathrooms`, `tvLounges`, `drawingRooms`, `diningRooms`, `powderRooms`, `kitchens`, `additionalKitchens`, `serviceKitchens`, `pantries`, `studyRooms`, `prayerRooms`, `familyLounges`, `guestRooms`, `dressingRooms`, `storeRooms`, `laundryRooms`, `servantQuarters`, `servantBathrooms`, `basementRooms`, `lobbies`, `receptionAreas`, `homeOffices`, `homeGyms`, `homeTheatres`, `steamRooms` |
| `outdoor` (integer counts 0–50) | `terraces`, `balconies`, `openTerraces`, `roofAccess`, `lawnGardens`, `frontYards`, `backyards`, `courtyardsPatios`, `verandas`, `carPorches`, `coveredGarages`, `openParking`, `basementParking`, `rooftopSittingAreas`, `bbqAreas` |
| `interior` (string array, max 50) | `tiles`, `marbleFlooring`, `woodenFlooring`, `builtInWardrobes`, `fittedKitchen`, `kitchenAppliances`, `falseCeiling`, `doubleGlazedWindows`, `centralAc`, `heatingSystem`, `solarSystem`, `upsGeneratorBackup`, `waterTank`, `waterFiltration`, `lift`, `intercom`, `cctv`, `broadbandInternet` |
| `furnishing` | `Furnished`, `Semi-furnished`, `Unfurnished` |
| `community` (string array, max 30) | `gatedCommunity`, `securityStaff`, `maintenanceStaff`, `mosque`, `park`, `childrensPlayArea`, `communityCentre`, `swimmingPool`, `communityGym`, `sportsArea`, `walkingTrack`, `wasteDisposal` |
| `nearby` (string array, max 10) | `school`, `hospital`, `market`, `mosque`, `publicTransport` |

These groups are validated in `PropertiesService.validateFeatureGroups`, in addition to DTO validation. Website display mappings include Buy → Sale, Apartment → Flat, Sq.Ft → SqFt, and Sq.Yd → SqYd. Native values must match the API; do not introduce new categories, location restrictions or fields from display labels.

### Publication and lifecycle distinctions

1. Creating with `submissionMode: 'inventory'` sets property status/inventory status to `available` and does not create an advertisement.
2. Creating with `submissionMode: 'advertise'` (also the omitted-mode default) sets property status to `published`, inventory status to `available`, and creates a published advertisement with `approvedAt`/`publishedAt` immediately. A new mandatory admin queue must not be added.
3. Advertising an existing inventory record through `POST /properties/:id/advertisement` is different: published/pending-review ads are returned idempotently; otherwise the service creates/resubmits `pending_review` and sets the property to `pending_approval`. Archived inventory must first be restored; sold/rented/unavailable inventory cannot be submitted. This particular backend review path must be preserved.
4. `PUT /properties/:id` edits fields and does not publish an inventory record by changing `submissionMode`.
5. Nonavailable inventory statuses end its advertisement and revoke active exact-location shares. Returning inventory to available does not automatically resume an ended ad.
6. Archive preserves the property, images, leads, messages, saved references and analytics, ends applicable ads and revokes active exact-location shares. Restore clears archive metadata and does not automatically make an ad live.
7. Property schema states include `draft`, `pending_approval`, `published`, `rejected`, `available`, `sold`, `rented`, `reserved`, `unavailable`. Advertisement state and `agentArchived` are separate dimensions. A property status alone is insufficient to label an advertisement live.

The add-property website page contains an admin-review banner that conflicts with current direct-advertise creation service behavior. The native implementation must follow the current backend and the user's explicit publication instruction, not that stale banner.

## 6. Images, ordering, partial failures and known contract issue

| Method/path | Input | Confirmed response/behavior |
| --- | --- | --- |
| `POST /properties/:id/images` | Multipart field `images`, **one file per request** | `{ images, imageMetadata, uploaded }`; owner checked; JPEG/PNG/WebP; file at most 10 MiB; listing at most 10 images; fingerprint deduplication supports retry |
| `PUT /properties/:id/images/order` | `{ images: string[] }` | `{ images, imageMetadata }`; exact permutation of current saved URLs, each once; first image becomes cover |
| `DELETE /properties/:id/images` | `{ url: string }` | `{ removed, fileDeleted }`; removes that saved image reference, reorders metadata and attempts safe unreferenced-file cleanup; idempotent missing-reference behavior |

Storage is filesystem-backed through the existing `PropertyImageStorageService`. The server verifies image bytes/MIME, sanitizes with Sharp, strips metadata, chooses a generated filename and serves the result through its existing image route. No storage/configuration changes or upload-directory cleanup are in scope.

The website saves the property first, retains its new ID across a subsequent media failure, removes queued saved images, uploads local files sequentially, substitutes returned URLs after each successful upload and applies final order. Media upload uses a longer request timeout. Native retry must retain the saved property ID and completed image operations; restarting `POST /properties` after a photo failure risks a duplicate listing. Duplicate taps also need a session-scoped mutation gate. Do not claim full save completion while media/order steps have failed.

**Confirmed development contract issue:** `RemovePropertyImageDto.url` requires an absolute HTTP(S) URL. Development `PropertyImageStorageService` can store and return relative `/api/v1/properties/images/...` URLs. The shared web/native response interceptors also normalize private-network image URLs to relative paths. `removeImage` matches the submitted URL against the stored string exactly. Replacing it with an arbitrary absolute origin is not a verified fix and can fail to remove the stored reference. Full removal parity for these URL shapes needs an approved backend contract correction; native code must surface the failure and preserve the image instead of reporting success. Production absolute public-image URLs that remain unchanged are supported. Reordering accepts exact relative saved URLs and does not have this absolute-URL DTO restriction.

## 7. Advertisements, analytics and activity

| Method/path | Input | Confirmed response/behavior |
| --- | --- | --- |
| `GET /properties/agent/my-ads` | No pagination query | Own full advertisement array, creation descending; `id`, `propertyId`, `agentId`, `status`, dates, moderation notes and populated property |
| `PUT /properties/advertisements/:id/status` | `{ status: 'published' | 'paused' | 'ended' }` | Updated owner advertisement; enforce existing publish eligibility and approval checks |
| `GET /properties/agent/analytics` | `days=1`, `7` or `30` (default 7) | `{ source: 'database', days, definition, totals, daily, properties }` |
| `GET /properties/agent/activity` | No body | Ten newest synthesized listing/ad/analytics activities; each `{ id, title, description, href, occurredAt }`; not a full audit log |
| `GET /crm/stats` | No body | `{ totalLeads, newLeads, siteVisits, negotiations, closedWon, lost }` from own CRM data |
| `GET /crm/activity` | No body | Ten newest synthesized lead activities; `{ id, title, description, occurredAt }` |

Advertisement states are `draft`, `pending_review`, `published`, `rejected`, `paused`, `ended`, `removed`. Agent status actions accept only published/paused/ended, not arbitrary enum writes. Publishing/resuming requires `approvedAt`, an existing published/paused/ended ad, and an associated available, active, unhidden/unremoved property owned by the advertisement agent. Pausing/ending revokes active exact-location shares. Backend errors must remain visible if eligibility changes after screen load.

Analytics metric names are `propertyViews`, `peopleReached`, `callClicks`, `whatsappClicks`, for totals and per-property data. Daily rows are server-generated UTC dates. People reached means distinct privacy-preserving visitor identifiers over the requested interval; summing daily or per-property reach produces a misleading global count. Dashboard totals must use `totals`; owned-listing/ad status counts may be derived from their complete returned collections with archive/inventory/ad dimensions labeled accurately. Conversation counts must not be derived from the capped inbox.

The website's real dashboard is `LiveAgentAnalytics`; older disconnected statistic widgets and mock/store defaults are not data sources. The native dashboard should query sections independently, retaining confirmed cached values with a refresh warning, and offer loading, empty, retry and refresh states for each.

Sponsored campaign creation/editing, placement selection, scheduling, media/settings and management analytics are under admin-only `/admin/promotions` controllers. Public `/promotions` serving/event/media routes do not grant agent campaign management. No agent payment, subscription, pricing or standalone campaign API was found.

## 8. Leads and inquiries

| Method/path | Input | Confirmed response/behavior |
| --- | --- | --- |
| `GET /crm/leads` | Optional `status` in lead-status enum | Complete own lead array, creation descending; no server pagination or free-text/type/purpose search |
| `POST /crm/leads` | Required `clientName`, `clientPhone`; optional fields below | New own lead; server sets authenticated `agentId` |
| `PATCH /crm/leads/:id/status` | `{ status, notes? }` | Updated own lead or not-found; enum changes supported, no transition graph |

Optional create fields are valid `clientEmail`, Mongo ID `propertyId`, string `propertyTitle`, supported `status`/`source`, numeric `budget`, string `interestedCity`, string `notes`. Lead statuses are `new`, `contacted`, `site_visit_scheduled`, `negotiation`, `closed_won`, `lost`. Sources are `marketplace`, `direct_whatsapp`, `phone_call`, `referral`, `website_chat`. The website labels contacted as Connected. No assignment, general edit, follow-up scheduling, or deletion endpoint was found. The status API only writes truthy notes; clearing notes is not supported by that operation.

Leads can carry listing, advertisement and conversation associations. Existing agent-visible contact fields may be shown; `buyerId` and `visitorHash` are selected out and must not be reconstructed or exposed. Conversation serialization does not provide buyer email/phone just because a visitor/buyer name is available.

The website quick-lead UI encodes type/purpose into `propertyTitle` and a preferred locality into `interestedCity`. Budget-range controls are local state and are not sent/persisted by that flow. There is no structured persisted lead purpose/type/budget-range contract. Preserve actual persisted data and explain unsupported persistence rather than silently inventing fields.

`CrmService.createLead` accepts a syntactically valid `propertyId` without an explicit referenced-property ownership lookup. The native selector should offer only records returned by the own manager collection, but this does not replace a backend ownership guarantee. A complete server-enforced relationship guarantee for manually created lead links requires an approved backend correction; no backend change is authorized in Phase 4.

The website's match drawer ranks owned inventory by society and type, then opens an editable WhatsApp pitch. Calls and WhatsApp use user-initiated external links, not an agent message-sending API. No automatic outbound contact or unverified availability/transfer guarantee should be added.

## 9. Agent conversation and message contracts

| Method/path | Input | Confirmed response/behavior |
| --- | --- | --- |
| `GET /messages/agent/unread-count` | No body | `{ count }`: number of active conversations with `unreadForAgent > 0`, **not total unread messages** |
| `GET /messages/agent/conversations` | Optional `q` | Active own inbox, last-message descending, maximum 200; search visitor name or owned property title/area/city; trimmed query capped at 100; property search matches capped at 100 |
| `GET /messages/agent/conversations/:id` | Conversation ID | Owned conversation detail, including nonactive state and available listing context |
| `GET /messages/agent/conversations/:id/messages` | `limit` (default 30, max 50), optional opaque `before` | `{ messages, hasMore, nextBefore }`; chronological page; stable createdAt/ID ordering; read side effects |
| `POST /messages/agent/conversations/:id/messages` | `{ content, idempotencyKey }` | Confirmed sent message; content 1–2000 and non-whitespace, UUID-format idempotency key; rate-limited |

Conversation context includes `id`, `propertyId`, `advertisementId`, `leadId`, `visitorName`, status, last-message preview/sender/time, unread counters and created date; property context may be missing/inaccessible. Message records include `id`, `conversationId`, `senderType`, `content`, `createdAt`, `readAt`, `deliveryStatus`. Buyer/visitor bubbles are incoming; agent bubbles are outgoing.

The returned cursor is an opaque timestamp-plus-ObjectId string separated by `|`; pass it back unchanged and let Axios encode it. The service also accepts a timestamp-only cursor. Page merging must deduplicate IDs and retain server timestamp/ID order, including equal timestamps. A selected conversation must still be reachable by ID even when absent from the capped active-inbox response.

Reading agent messages marks buyer/visitor messages read and resets the conversation's agent unread counter. There is no separate agent mark-read endpoint. Re-fetch authoritative inbox/count after successful read. Message sends are limited to 20 per sender/conversation/minute. Retry the same failed send with the same idempotency key/content; retain the draft and prevent parallel duplicate sends. Never persist private drafts insecurely or reuse buyer/visitor endpoints for these operations.

The website refreshes inbox/selected messages every four seconds and its unread sidebar badge every 15 seconds. Native polling must be focused/foreground-only and stop on account change, blur/background and logout. Read-state invalidation must not create an endless fetch/invalidate loop.

## 10. Verified-agent requirements and offers

| Method/path | Input | Confirmed response/behavior |
| --- | --- | --- |
| `GET /requirements/agent` | No pagination/filter contract | Up to 100 published requirements, newest createdAt/ID first; redacted summary, offer count and whether current agent submitted |
| `GET /requirements/agent/properties` | No body | Own eligible published, available, unhidden/unremoved/unarchived properties with published advertisements |
| `GET /requirements/agent/offers` | No body | Own full offer history, newest first; status, message, dates, conversation link and permitted requirement/property summaries |
| `POST /requirements/agent/:id/offers` | `{ propertyId, message? }`, message max 1500 | New pending offer with IDs/status/date; requirement must be published, property owned and eligible; one offer per agent/requirement |

Backend redaction excludes buyer identity, private accepted-offer/moderation fields and contact information in requirement text. Preserve it. The website ranks eligible properties using purpose/type/city/locality, price range, area/unit and bedroom/bathroom criteria (`frontend/src/lib/requirements.ts`). Strong/partial ranking is not a new eligibility constraint: other eligible listings remain selectable. No agent offer-edit or withdrawal endpoint exists. Accepted offers can open the resulting agent conversation. Website refresh is every ten seconds while active.

## 11. Exact-location management

| Method/path | Input | Confirmed response/behavior |
| --- | --- | --- |
| `GET /properties/:id/private-location` | Owner property ID | `{ location: null | { latitude, longitude, address } }`; manager-only read |
| `PUT /properties/:id/private-location` | `{ latitude, longitude, address? }` | `{ saved: true }`; latitude -90…90, longitude -180…180, address max 300; encrypted storage, legacy public exact fields unset |
| `GET /properties/:id/location-shares` | Owner property ID | Array `{ id, createdAt, expiresAt, revokedAt }`; no recipient contact/token serialization |
| `POST /properties/:id/location-shares` | `{ recipientEmail }` valid/max 254 | `{ id, shareUrl, expiresAt }`; registered buyer required, saved encrypted location and currently active/published/available property with published advertisement required |
| `DELETE /properties/:id/location-shares/:shareId` | Owned property/share IDs | Existing backend revocation operation; no arbitrary recipient/public access |

Share lifetime comes from the current backend configuration (service fallback is 24 hours); native code must use returned `expiresAt`, not invent scheduling controls. The resulting URL is recipient-bound and carries a sensitive token in its fragment. It must never be logged, placed in query keys, insecure storage, analytics or reports. Use only an explicit recipient-sharing action, retain it transiently, clear it on account/screen change, and keep coordinates out of public listing forms. The website's copy/WhatsApp handoff should be adapted without automatic delivery. Token values are intentionally not recorded here.

## 12. Account isolation and proposed native structure

Existing `/agent` access is already guarded by `role === 'agent' && profileComplete === true` in the root Expo Router layout. Incomplete agents have a separate profile-completion route. Buyers, technicians and admins must remain excluded. The root layout and existing role/authentication code need no change for the proposed design.

Proposed new code is confined to `mobile/src/features/agent/` and `mobile/src/components/agent/`, with new focused tests and Phase 4 reports. The workspace will use validated view parameters under the existing `/agent` route, following the existing buyer workspace convention; it must preserve Android history/back behavior and a safe dashboard fallback for cold entry. Only validated listing/conversation IDs may open detail views. Existing native public property detail may be opened through its current route; nonpublic inventory uses the owner manager detail rather than making it public.

Create a separate agent session scope using the existing store without changing it: account ID plus a monotonically changing session version, abort controller, current-session checks around every private request, and keys beginning `['private', 'agent', accountId, version, ...]`. Abort/isolate old requests; remount local state at session changes; never put account-private data in public keys. Existing sign-out cleanup already removes private queries. Sensitive drafts/files/location tokens remain memory-only and are cleared when leaving the owning account.

Use the shared Axios client, error/media utilities, QueryClient, field/button/select/query-state components and image picker unchanged. Reuse message/pagination behavior as a pattern, while keeping agent-specific transport and sender/read rules separate. After a confirmed profile update, re-fetch the own profile and synchronously apply it only if its captured agent session is still current; do not let an older async identity write overwrite a different account. Do not change or weaken existing SecureStore or 401 behavior.

Invalidation must remain within the captured agent scope: listing writes refresh the exact manager/list/advertisement/overview data affected; message reads/writes refresh the selected conversation and authoritative unread count; CRM writes refresh lead collection/stats/activity; agency writes refresh its profile and confirmed own identity where renamed; offers refresh requirement and own-offer data. Preserve independently failed sections and confirmed values during refresh failures.

## 13. Protected file requiring explicit approval

Only one existing Phase 0–3 file is currently proposed for modification:

**`mobile/src/app/agent/index.tsx`**

Reason: the only existing, explicitly guarded native agent business entry currently renders `RolePlaceholder`. New components cannot replace the placeholder without wiring that entry to the new workspace.

Exact proposed adapter change:

```diff
-import { RolePlaceholder } from '@/components/RolePlaceholder';
+import { AgentWorkspace } from '@/components/agent/AgentWorkspace';

 export default function AgentHome() {
-  return <RolePlaceholder area="Agent dashboard" webPath="/agent" signOutTo="/login" />;
+  return <AgentWorkspace />;
 }
```

No change is proposed to `mobile/src/app/_layout.tsx`, auth/session/role files, existing buyer/public/property-care components, package/config/environment files or existing tests. If implementation discovers another protected-file change is necessary, report its exact change and obtain separate approval first. Existing tests must remain unchanged.

The Phase 4 request, section 12, explicitly says: "Do not modify protected Phase 0–3 files without first reporting the exact file, reason and proposed change. Wait for approval before modifying any protected file." This adapter is therefore **proposed only and has not been applied**. User approval is required before changing it.

## 14. Missing API support and limitations

| Capability/issue | Evidence and effect | Required support or Phase 4 treatment |
| --- | --- | --- |
| Personal agent name/email/phone/password editing | Users controller offers own read and avatar/address update only | Display unsupported fields read-only; a new authorized agent self-service endpoint would be needed to edit them |
| Full image removal for relative/normalized development URLs | Absolute-URL removal DTO conflicts with relative stored URLs and exact string matching | Surface failure; backend contract correction requires separate review/authorization; no origin-rewriting workaround |
| Server-enforced property ownership on manually linked CRM leads | CreateLeadDto validates ID shape; createLead does not load referenced property | Only own property options in native UI; document backend enforcement gap; approved service validation required for full guarantee |
| Persisted structured lead requirement/budget range | Website local controls exceed CreateLeadDto fields | Preserve actual scalar/text fields; new schema/DTO/service support would require separate approval |
| Lead assignment, general edit/delete, scheduling and clearing notes | No route; status update ignores empty notes | Do not invent controls or claim persistence |
| Complete inbox beyond 200 / published requirements beyond 100 | Fixed server caps, no continuation contract | Label limits; search inbox through supported `q`; do not claim global counts from capped arrays; backend paging needed for full uncapped history |
| Sponsored campaign creation/edit/scheduling/placement/payment | Management controller is admin-only; no agent payment/subscription operations | Preserve restriction; implement supported property advertisements |
| Agent notifications and call logs | Website says notifications unavailable; calls page is conversations | No invented notification/call-log API; retain supported unread conversations and click metrics |
| Offer edit/withdraw and logo/cover deletion | No verified operations | Preserve supported create/replace/gallery-retention actions only |
| Mutation recovery after process termination | Listing/agency/lead creation lacks a general client idempotency contract | Prevent concurrent duplicate taps and retain confirmed progress in current session; do not silently auto-retry ambiguous creation failures or promise process-restart recovery |

These limitations do not prevent implementation of the other verified native workflows. Backend, website, schema, configuration, migrations and operational changes remain out of scope.

## 15. Baseline checks and implementation validation plan

Checks actually executed during this audit:

- `node --test mobile/test/*.test.cjs` from the repository root: **211 tests passed, 0 failed, 0 skipped**. Existing tests were not changed.
- `npm.cmd run typecheck` in `mobile/`: **passed** (`tsc --noEmit`, exit 0).
- Read-only Git status/source/manifest/guard/DTO inspection; a SHA-256 snapshot of all 144 existing mobile source and test files was captured in the audit session for change detection.
- The 144 source/test hashes were compared after writing this report: all unchanged, none missing. This report is the sole newly created file in this audit; Git still reports the pre-existing untracked `mobile/` directory.

No focused Phase 4 tests exist yet and none are claimed as passing. Phase 4 implementation tests must cover independent dashboard sections and authoritative counts; profile validation/confirmed session refresh; owner listing reads, create/edit/publication/status/archive; image ordering/retry progress; supported ad actions; CRM operations; agent message cursor order/deduplication/idempotency/read effects; agency/requirement/location operations; account-switch cancellation; stale completion suppression; role/deep-link guards; and duplicate mutation prevention. Run focused tests, the unchanged full suite, typecheck, protected-file integrity checks, `git diff --check` and explicit whitespace checks for new untracked files after implementation.

There is no mobile lint script or installed lint toolchain. The user explicitly prohibits installing lint dependencies or changing configuration for lint; no lint installation or lint success is claimed. No build, emulator, physical-device test, deployment, Git staging or commit occurred. No servers were stopped. Backend, website, database, environment/secrets, manifests/dependencies and production configuration were untouched. This audit and its test results are source-level only.

Implementation must remain in Phase 4 and stop before Phase 5.
