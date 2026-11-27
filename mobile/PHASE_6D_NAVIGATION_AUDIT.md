# Phase 6D — Navigation & Deep Linking Audit

**Date:** 2026-11-20

**Scope:** H5 (website-to-native navigation) and M2 (placeholder/incomplete destinations) only

**Method:** Read-only source inspection plus official Expo SDK 58 documentation review. No implementation, build, deployment, database operation, or device test was performed.

## 1. Executive summary

**Verdict: FAIL for cross-platform deep-link readiness; PASS for preserving current authorization boundaries.**

- **H5 is confirmed, High severity.** The Android project has the custom `gharsafar` scheme, but it has no HTTPS App Link intent filter, no `autoVerify`, and no repository `assetlinks.json`. Standard website URLs therefore are not registered to open this app. Source evidence: `mobile/app.json:12-20,31`, `mobile/android/app/src/main/AndroidManifest.xml:20-30`, and the repository-wide absence of `assetlinks.json`.
- Adding only an App Link filter would still be unsafe functionally. The website's canonical property and agent paths contain `<slug>-<ObjectId>`, while native property and agent loaders accept a bare 24-hex ObjectId. Agency website profiles use `/agencies/<slug>` while native uses `/agencies/profile?name=<exact-name>`. These are confirmed route/identifier mismatches.
- Website buyer, agent, Care, and technician screens are separate nested paths; native consolidates each role into a single route with a `view` query. Care, technician, and agent record-detail views also require a process-local session-generation marker. Durable web URLs cannot copy that marker; an authenticated inbound adapter must validate the durable identifier and create a current-session internal route after session restoration.
- Signed-out protected links do not currently preserve or resume an intended native destination. `Stack.Protected` has no `redirectTo`; denied navigation falls to the root, where a signed-out user sees the public marketplace unless a pre-existing session notice exists. Wrong-role users are not exposed to the requested protected screen, but they are sent to their own role home rather than a specific denial/return flow.
- **M2 is confirmed, Medium severity.** Active Home, footer, and buyer controls still send implemented Property Care, buyer notifications, and agent listing creation to `coming-later`, and the buyer dashboard still labels Property Care as future work.
- No Critical issue was found. The absence of HTTPS interception prevents the broken mappings from exposing native private screens today. Backend role, ownership, assignment, and recipient checks remain authoritative.
- The private-location recipient flow is intentionally and safely browser-based today. The shared URL contains an opaque token in the fragment, not coordinates or an address; the website requires authentication and the backend matches the token to the invited buyer before returning exact location. No native `/shared-location` route exists. It should remain excluded from native App Link handling unless a separately reviewed native recipient flow is implemented.
- Cold-start and already-running behavior was **not device-verified**. Source configuration alone cannot establish Android domain verification, intent delivery, back-stack behavior, or installed-build behavior.

## 2. Finding classification

| ID | Severity | Status | Finding |
|---|---|---|---|
| H5-A | High | Confirmed | No HTTPS Android App Link registration or source-controlled website association. |
| H5-B | High | Confirmed | Canonical website property URLs are rejected by native's bare-ObjectId parser. |
| H5-C | High | Confirmed | Protected website paths do not map to native's single-route `view` model; signed-out return-to flow is lost. |
| H5-D | Medium | Confirmed | Canonical agent and agency profile identifiers/paths do not map to native loaders. |
| H5-E | Medium | Confirmed source risk | The canonical website origin is deployment-configured, while native public property sharing hardcodes `https://gharsafar.vercel.app`; domain equality is not guaranteed by source. |
| H5-F | Low | Runtime unverified | Custom-scheme cold/warm handling is configured conventionally but was not tested on Android. |
| M2-A | Medium | Confirmed | Property Care, buyer notifications, and agent listing creation still have active placeholder handoffs. |
| M2-B | Low | Confirmed | A signed-in non-buyer reaching Save Search receives buyer-only text but no account-switch/sign-in action. |
| M2-C | Low | Confirmed | Agent agency/requirement tools display property records without a property-detail navigation action. |

## 3. Website-to-native route mapping

Expo Router gives each file in `src/app` a URL matching its file location; this is the basis used below ([Expo Router core concepts](https://docs.expo.dev/router/basics/core-concepts/)). The table distinguishes an actual equivalent from a similarly named but semantically different route.

**Current HTTPS behavior for every row:** the app has no HTTPS VIEW intent filter, so Android is not configured by this project to open the native app. The website remains the effective handler. “Native result” describes what would happen only after a correctly associated HTTPS link or an equivalent custom-scheme URL reaches Expo Router.

| Website URL pattern and source | Expected native screen | Actual native route/source | Parameter/auth mapping | Result if routed natively |
|---|---|---|---|---|
| `/` | Public marketplace | `/` (`mobile/src/app/index.tsx:14-37`) and `/home` | `/` redirects signed-in users to role home; `/home` is always public. | Partial semantic match. Signed-in website home and native root do not behave alike. |
| `/properties?<filters>&page=N` (`frontend/src/app/(public)/properties/properties-client.tsx:51-71,100-125`) | Property search | `/properties` (`mobile/src/app/properties.tsx:63-96`) | Purpose, city, `keyword`/`area`, property type, price, area, bedrooms, sort, and page are intentionally mirrored in `mobile/src/features/marketplace/search.ts:41-77`. Public. | Correct path and common query mapping, but HTTPS does not open the app. |
| `/property/<slug>-<ObjectId>`; bare IDs redirect to this canonical form (`frontend/src/lib/seo/slug.ts:36-46,69-70`; `frontend/src/app/(public)/property/[id]/page.tsx:42-49,73-91`) | Property details | `/property/[id]` (`mobile/src/app/property/[id].tsx:140-167`) | Native `normalizePropertyId` accepts only a bare ObjectId (`mobile/src/features/property-details/presentation.ts:104-110`). Public. | **Fails safely as “invalid link.”** It does not open another property. Native itself creates/shares this canonical website URL at `mobile/src/features/property-details/contact-actions.ts:1,81-91,105-115`, so future App Links would expose the mismatch immediately. |
| `/agents` | Public agent directory | `/agents` | No record parameter; public. Internal cards use `agentHref` (`mobile/src/features/marketplace/routes.ts:5-6`; `mobile/src/components/marketplace/DiscoveryCards.tsx:10-18`). | Correct path, HTTPS gap only. |
| `/agents/<slug>-<ObjectId>`; bare IDs redirect to canonical (`frontend/src/lib/seo/slug.ts:73-75`; agent route `frontend/src/app/(public)/agents/[id]/page.tsx:15-21,51-84`) | Public agent profile | `/agents/[id]` (`mobile/src/app/agents/[id].tsx:15-25`) | Native passes the whole segment to `fetchPublicAgent`, which requires a bare ObjectId (`mobile/src/features/marketplace/api.ts:146-151`). Public. | **Fails safely with a blocking validation error.** No unrelated agent opens. |
| `/agencies` | Agency directory | `/agencies` | Public list. | Correct path, HTTPS gap only. |
| `/agencies/<agency-slug>` or non-Latin fallback `/agencies?name=<exact-name>` (`frontend/src/lib/seo/slug.ts:77-80`; agency route `frontend/src/app/(public)/agencies/[slug]/page.tsx:15-25,50-87`) | Agency profile | `/agencies/profile?name=<exact-name>` (`mobile/src/app/agencies/profile.tsx:14-24`; builder `mobile/src/features/marketplace/routes.ts:7-8`) | Website resolves slug to exact name server-side. Native has no `/agencies/[slug]`; native `/agencies` ignores `name`. Public. | Slug path is unmatched; query fallback opens the directory rather than the profile. |
| `/projects` and `/projects/<slug>` (`frontend/src/app/(public)/projects/[slug]/page.tsx:12-16,35-38`) | Project list/detail | `/projects`, `/projects/[slug]` (`mobile/src/app/projects/[slug].tsx:21-47`) | Slug is passed to the same public API shape. | Correct path/identifier at source level, HTTPS gap only. |
| `/post-property` | Role-aware listing entry | Agent workspace create view | No `/post-property` route. Native implementation is `/agent?view=create` (`mobile/src/components/agent/AgentWorkspace.tsx:17-41`). | Unmatched website-shaped route; current native buttons use a placeholder instead. |
| `/maintenance` and `/maintenance/services/<slug>` | Public Property Care landing/service detail | No equivalent public native route | `/care?view=services` is an authenticated buyer workspace, not the public website landing (`mobile/src/components/property-care/CareWorkspace.tsx:17-37`). | **Not equivalent.** Keep browser fallback unless public native content is separately approved. |
| `/buyer` and `/buyer/profile` | Buyer dashboard/profile | `/buyer` and `/buyer?view=profile` (`mobile/src/app/buyer/index.tsx:17-33,52-60`) | Buyer-only. Website guards preserve `returnTo` (`frontend/src/components/buyer/BuyerAccessGuard.tsx:28-47`); native does not. | Root dashboard works only with the native route shape; nested website profile path is unmatched. |
| `/buyer/saved-properties` (`frontend/src/app/(dashboard)/buyer/saved-properties/page.tsx:1-9`) | Saved properties | `/buyer?view=saved-properties` (`mobile/src/app/buyer/index.tsx:34`) | Buyer-only; records open native bare-ID property routes through `PropertyListCard`. | Website path is unmatched. Native query route works after an authenticated internal navigation. |
| `/buyer/saved-searches`, `/buyer/inquiries`, `/buyer/notifications`, `/buyer/requirements` | Matching buyer tools | `/buyer?view=saved-searches|inquiries|notifications|requirements` (`mobile/src/app/buyer/index.tsx:35-40`) | Buyer-only. | Website paths are unmatched; actual native query routes work internally. |
| `/buyer/inquiries?conversation=<ObjectId>` | Buyer conversation | `/buyer?view=conversation&id=<ObjectId>[&buyerSession=<current>]` | A supplied marker must match; no marker is allowed for a plain authenticated deep link (`mobile/src/features/buyer/messaging.ts:77-80`; `mobile/src/components/buyer/BuyerConversation.tsx:17-20`). Backend ownership remains authoritative. | No adapter translates `conversation` to `view`/`id`; website path is unmatched. |
| `/buyer/requirements/<ObjectId>` (`frontend/src/app/(dashboard)/buyer/requirements/[id]/page.tsx:8-14`) | Requirement/offers detail | `/buyer?view=requirement&id=<ObjectId>[&buyerSession=<current>]` | ObjectId validated; missing marker is allowed, supplied stale marker rejected (`mobile/src/components/buyer/BuyerRequirements.tsx:98-108`). Backend is buyer-owned. | Website path is unmatched; a future adapter can safely create the query route after authentication. |
| `/buyer/maintenance[/new|/<id>]` | Legacy Care entry | Website redirects to `/care...`; native uses `/care` | Website detail redirect evidence: `frontend/src/app/(dashboard)/buyer/maintenance/[id]/page.tsx:1-7`. | No native nested route. Treat as a web legacy alias, not a native canonical route. |
| `/care`, `/care/new?category=<key>`, `/care/requests`, `/care/history`, `/care/quotations`, `/care/payments`, `/care/passport`, `/care/complaints`, `/care/notifications` | Customer Care views | `/care?view=dashboard|new|requests|history|quotations|payments|passport|complaints|notifications` (`mobile/src/components/property-care/CareWorkspace.tsx:22-37`) | Buyer-only. Category must be valid **and** carry current `careSession` (`mobile/src/features/property-care/request-draft.ts:27-39`). | Website paths are unmatched. Copying the durable category alone would currently fall back to the first category; adapter must validate it after restoring the current buyer session. |
| `/care/requests/<ObjectId>` (`frontend/src/app/care/requests/[id]/page.tsx:1-6`) | Customer request detail | `/care?view=detail&id=<ObjectId>&careSession=<current>` | Bare ObjectId and exact current process-local marker required (`mobile/src/components/property-care/CareWorkspace.tsx:27-37`). Buyer-only, backend-owned. | Website path is unmatched; durable URL cannot supply the marker. Map only after authenticated session restoration. |
| `/technician`, `/technician/jobs`, `/technician/history`, `/technician/profile`, `/technician/updates` | Technician dashboard/views | `/technician?view=dashboard|jobs|history|profile|notifications` (`mobile/src/components/property-care/CareWorkspace.tsx:25-37`; `mobile/src/app/technician/index.tsx:1-5`) | Technician-only; active-profile read also gates content. | Root path can match; nested website paths are unmatched. |
| `/technician/jobs/<ObjectId>` (`frontend/src/app/(dashboard)/technician/jobs/[id]/page.tsx:3-10`) | Technician job detail | `/technician?view=detail&id=<ObjectId>&careSession=<current>` | ObjectId/current marker required; technician-only; backend assignment and active-technician guards apply. | Website path is unmatched; durable URL cannot supply the marker. |
| `/agent`, `/agent/listings`, `/agent/add-property`, `/agent/ads`, `/agent/leads`, `/agent/agency-profile`, `/agent/requirements` | Agent business views | `/agent?view=dashboard|listings|create|ads|leads|agency|requirements` (`mobile/src/components/agent/AgentWorkspace.tsx:17-41`) | Complete-agent-only. Website paths have no native aliases. | `/agent` works; nested paths are unmatched. |
| `/agent/listings/<ObjectId>/edit` | Agent listing editor | `/agent?view=edit&id=<ObjectId>&agentSession=<current>` | ObjectId/current process-local marker required (`mobile/src/components/agent/AgentWorkspace.tsx:30-41`). Backend ownership remains authoritative. | Website path is unmatched; adapter must map after session restoration. |
| `/agent/calls` | Agent calls/messages area | No exact native `calls` destination | Native has `leads`, `inbox`, and `conversation`, but no `calls` view (`mobile/src/components/agent/AgentWorkspace.tsx:17-19`). | No source-confirmed one-to-one native destination. Browser fallback is safer until product mapping is approved. |
| `/login`, `/register`, `/agent/register`, `/property-care/login`, `/property-care/register`, `/agent/profile-completion` | Authentication entries | `/login`, `/register`, `/agent-register`, `/care-login`, `/care-register`, `/agent/profile-completion` | Several website and native path names differ. Auth routes are protected to signed-out users (`mobile/src/app/_layout.tsx:110-117`). | Only `/login`, `/register`, and profile-completion have matching path names. |
| `/shared-location#token=<opaque-token>` | Authorized exact-location recipient view | **No native route by design** | Browser flow described in section 7. | Current safe browser handoff; must not be accidentally claimed by a broad App Link filter. |

## 4. H5 — Deep-link configuration findings

### H5-A — HTTPS App Links are absent (High, confirmed)

Evidence:

- `mobile/app.json:12-20` declares Android package `com.gharsafar.app`; `:31` declares custom scheme `gharsafar`.
- `mobile/app.json` has no `android.intentFilters`. `mobile/app.config.ts:23-33` only merges config and appends `expo-build-properties`; it adds no link association.
- `mobile/android/app/src/main/AndroidManifest.xml:25-30` registers only `<data android:scheme="gharsafar"/>`. The HTTPS `<queries>` entry at `:8-14` only declares package visibility for outbound HTTPS intents; it is not an inbound activity intent filter.
- No `assetlinks.json` exists in the repository, including `frontend/public/.well-known/assetlinks.json`.
- The native public-property share origin is hardcoded as `https://gharsafar.vercel.app` (`mobile/src/features/property-details/contact-actions.ts:1`), but the website canonical origin comes from `NEXT_PUBLIC_SITE_URL` (`frontend/src/lib/seo/site.ts:13-29`) and is validated as an HTTPS production origin in `frontend/next.config.ts:88-108`. Source does not prove these two deployment values remain equal.
- No website source emits `gharsafar://` links. The custom scheme therefore has no website handoff path.

Expo's SDK 58 documentation requires an `android.intentFilters` entry with `autoVerify: true`, plus a two-way website association at `/.well-known/assetlinks.json` containing the Android package and signing certificate fingerprints ([Expo Android App Links](https://docs.expo.dev/linking/android-app-links/)). None is present in current source.

The live `https://gharsafar.vercel.app/.well-known/assetlinks.json` response could not be retrieved by the available web inspection tool, so deployed availability is **unverified**, not claimed absent. Fingerprint correctness also cannot be assessed from current repository source. Android verification requires an installed signed app and device verification; no device test was performed.

### H5-B/H5-D — Canonical identifier adapters are missing (High/Medium, confirmed)

- Website `splitSlugId` accepts bare IDs or `<slug>-<ObjectId>` and the server canonicalizes property/agent URLs (`frontend/src/lib/seo/slug.ts:36-46`; `frontend/src/app/(public)/property/[id]/page.tsx:42-49,73-91`; `frontend/src/app/(public)/agents/[id]/page.tsx:15-21,51-84`).
- Native property normalizes only a bare ObjectId (`mobile/src/features/property-details/presentation.ts:104-110`) and displays an invalid-link state (`mobile/src/app/property/[id].tsx:160-167`).
- Native agent sends the route segment to `fetchPublicAgent`, which rejects anything other than 24 hex characters (`mobile/src/app/agents/[id].tsx:15-25`; `mobile/src/features/marketplace/api.ts:146-151`).
- Native agency lookup requires the exact name in a query (`mobile/src/app/agencies/profile.tsx:14-24`; API `mobile/src/features/marketplace/api.ts:159-164`), while the website canonical path contains a slug and resolves it server-side (`frontend/src/app/(public)/agencies/[slug]/page.tsx:15-25`).
- Project slugs do map without a format mismatch (`mobile/src/app/projects/[slug].tsx:21-47`).

This behavior is safe against opening an unrelated record, but it prevents correct native navigation.

### H5-C — Protected-route restoration is missing (High, confirmed)

- Root native guards are role-specific: buyer owns `/buyer` and `/care`; complete agents own `/agent`; incomplete agents own profile completion; technicians own `/technician` (`mobile/src/app/_layout.tsx:119-131`).
- The protected groups do not specify `redirectTo`. Expo Router redirects a denied protected route to the anchor/first available route; SDK 58 supports an explicit `redirectTo` ([Expo protected routes](https://docs.expo.dev/router/advanced/protected/)).
- Native root then routes a signed-in user to their role home, but a normally signed-out user remains on the public marketplace (`mobile/src/app/index.tsx:23-37`; role destinations `mobile/src/features/auth/roles.ts:33-52`). No sanitized intended URL is retained.
- Website buyer, Care, technician, and agent guards preserve the intended route on sign-in (`frontend/src/components/buyer/BuyerAccessGuard.tsx:28-47`; `frontend/src/components/care/CareAccessGate.tsx:30-55`; `frontend/src/components/technician/TechnicianShell.tsx:50-78`; agent guard return paths at `frontend/src/components/crm/AgentAccessGuard.tsx:44-60,78-87`). Native behavior is therefore not equivalent.
- Care/technician/agent sensitive record views deliberately require a current process-local generation marker (`mobile/src/components/property-care/CareWorkspace.tsx:27-30`; `mobile/src/components/agent/AgentWorkspace.tsx:30-32`). An inbound adapter must not trust a durable URL to provide this value. It must restore and verify the session first, validate the identifier, then generate the internal current-session route.

### H5-F — Cold-start and warm-start status (Low, runtime unverified)

- `mobile/package.json:4` uses `expo-router/entry`; file routes are therefore URL-addressable under Expo Router.
- The custom scheme is present in app config and checked-in manifest (`mobile/app.json:31`; `mobile/android/app/src/main/AndroidManifest.xml:25-30`).
- `MainActivity` is `singleTask` (`mobile/android/app/src/main/AndroidManifest.xml:20`), and `mobile/android/app/src/main/java/com/gharsafar/app/MainActivity.kt:13-60` is the standard Expo activity with no app-specific link interception.

Source supports a conventional custom-scheme setup, but the following remain unverified without an installed Android build: custom-scheme cold start, delivery to an already-running activity, initial route after asynchronous session restoration, back-stack behavior, HTTPS domain verification, browser chooser behavior, and invalid-path behavior. There is no custom `mobile/src/app/+not-found.tsx`; an unmatched native path relies on Expo Router's default not-found behavior.

## 5. M2 — Placeholder and incomplete navigation findings

### M2-A — Implemented destinations still lead to `coming-later` (Medium, confirmed)

1. **Property Care is still advertised as future.**
   - Buyer dashboard defines `futureAreas = ['Property Care']` and renders it under “Coming soon” with no action (`mobile/src/components/buyer/BuyerDashboard.tsx:24,107-110`).
   - Home's Maintenance tab routes to `laterHref('maintenance')` (`mobile/src/components/marketplace/HomeHero.tsx:182-190`).
   - The real buyer Care workspace is mounted at `/care` (`mobile/src/app/care/index.tsx:1-5`; `mobile/src/components/property-care/CareWorkspace.tsx:17-20`).

2. **Buyer notifications are implemented but the public header bell is a placeholder.**
   - Header bell uses `laterHref('notifications')` without checking role (`mobile/src/components/marketplace/HomeHero.tsx:27-35,57-60`).
   - Buyer notifications are implemented at `/buyer?view=notifications` (`mobile/src/app/buyer/index.tsx:37`; route builder `mobile/src/features/buyer/routes.ts:5-9`) and are already directly accessible from the buyer dashboard (`mobile/src/components/buyer/BuyerDashboard.tsx:88-90`).

3. **Agent listing creation is implemented but three active CTAs remain placeholders.**
   - Home menu “Post Property” (`mobile/src/components/marketplace/HomeHero.tsx:37-42`).
   - Home “Add Property Free” (`mobile/src/components/marketplace/HomeSections.tsx:338-360`).
   - Footer “Post Free Listing” performs appropriate auth/role/profile checks but sends a complete agent to `laterHref('agent-add-property')` (`mobile/src/components/marketplace/SiteFooter.tsx:67-77,99-104`).
   - Actual creation view is `/agent?view=create` (`mobile/src/components/agent/AgentWorkspace.tsx:17-19,30-41`).

4. `LATER_FEATURES` itself still describes implemented public, Care, buyer, and agent destinations as later-phase work (`mobile/src/features/marketplace/later.ts:8-21`). Several stale public entries are currently unused, but the entries above are active and produce misleading UI. `LaterNotice` explicitly says phase-tagged items are available on the website but “coming to the app” (`mobile/src/components/LaterNotice.tsx:31-36`).

Minimal recommendation: replace only the active, now-implemented handoffs with role-aware native destinations. Preserve signed-out login, wrong-role denial, incomplete-agent profile completion, and the current backend guards. Do not broadly replace every `laterHref` entry.

### M2-B — Save Search signed-in non-buyer dead end (Low, confirmed)

`mobile/src/app/coming-later.tsx:17-25` redirects buyers to the real editor and gives signed-out users a Sign In button. A signed-in agent or technician sees “Sign in with a buyer account” but the button is deliberately hidden because `user` exists. Back navigation is still available through the enclosing screen, so this is not a trap, but it lacks an explicit safe account-switch/sign-in action.

### M2-C — Displayed property records without detail navigation (Low, confirmed)

- Agent agency view renders public agency listing titles/prices as `TextLine` only (`mobile/src/components/agent/Tools.tsx:49`), even though a public property route exists.
- Agent requirements view renders each eligible owned property as `TextLine` and as a choice, but provides no “View property” action (`mobile/src/components/agent/Tools.tsx:53-56`).

These do not silently execute an incorrect route, but they meet the requested “data displays without a detail destination” criterion. Add a public property-detail action only after confirming whether leaving the current workspace is desired.

### Searches that did not produce an additional confirmed defect

- Native public property, agent, agency, and project cards have explicit navigation handlers (`mobile/src/components/marketplace/PropertyListCard.tsx:19-45`; `mobile/src/components/marketplace/DiscoveryCards.tsx:10-75`; `mobile/src/components/marketplace/HomeSections.tsx:65-134,268-293`).
- Buyer saved properties use `PropertyListCard` (`mobile/src/components/buyer/BuyerListings.tsx:78-80`). Buyer notification destinations are type-validated and map only to property, conversation, requirement, or offer routes (`mobile/src/features/buyer/notifications.ts:53-59`).
- Care and technician list records have an explicit Open action (`mobile/src/components/property-care/CareWorkspace.tsx:42-48`); related notification paths are role-filtered before opening (`mobile/src/components/property-care/CareNotifications.tsx:9`).
- Public discovery screens fall back to `/home` when there is no back stack (`mobile/src/components/marketplace/DiscoveryScreen.tsx:13`); Care and agent workspaces fall back to their own root (`mobile/src/components/property-care/CareWorkspace.tsx:35`; `mobile/src/components/agent/AgentWorkspace.tsx:35`). No source-confirmed incorrect back fallback was found.
- Footer social icons intentionally render as non-links because the website has no configured social destinations (`mobile/src/components/marketplace/SiteFooter.tsx:35-52`). Terms, Privacy, and Agent Verification still use honest placeholders, and `mobile/src/features/marketplace/later.ts:22-25` records that the source website has no page at those addresses. They are not treated as M2 implementation regressions.
- `mobile/src/components/RolePlaceholder.tsx` exists but has no import/use outside its own file; no active route renders it.

## 6. Authentication and role safety

### Source-confirmed safeguards

- Public marketplace/detail routes remain public; private role routes are the `Stack.Protected` screens listed at `mobile/src/app/_layout.tsx:119-131`.
- Buyer route rendering also requires the current session account to equal the session user (`mobile/src/app/buyer/index.tsx:22-25`). Care/technician and agent workspaces key their subtrees by session generation (`mobile/src/components/property-care/CareWorkspace.tsx:18-20`; `mobile/src/components/agent/AgentWorkspace.tsx:21-24`).
- Invalid private record identifiers do not open unrelated records:
  - Care/technician require a 24-hex ID and exact current marker (`mobile/src/components/property-care/CareWorkspace.tsx:27-30`).
  - Agent requires `objectId` and exact current marker (`mobile/src/components/agent/AgentWorkspace.tsx:30-32`).
  - Buyer conversation/requirement routes validate 24-hex IDs and reject a supplied stale marker (`mobile/src/features/buyer/messaging.ts:77-80`; `mobile/src/components/buyer/BuyerRequirements.tsx:98-108`).
  - Public property and agent loaders validate a bare ObjectId and fail closed (`mobile/src/features/property-details/presentation.ts:104-110`; `mobile/src/features/marketplace/api.ts:146-151`).
- Backend authorization remains authoritative:
  - Buyer APIs: `backend/src/modules/buyer/buyer.controller.ts:27-29` and `backend/src/modules/requirements/buyer-requirements.controller.ts:21-23`.
  - Customer Care: `backend/src/modules/maintenance/customer-maintenance.controller.ts:43-74,108-146`.
  - Technician: `backend/src/modules/maintenance/technician-jobs.controller.ts:42-44` applies JWT, role, and active-technician guards.
  - Agent requirement tools: `backend/src/modules/requirements/agent-requirements.controller.ts:9-10` applies JWT and verified-agent guard.

### Confirmed navigation limitation

Signed-out users do **not** receive a destination-preserving native authentication flow for protected deep links. Wrong-role users are safely denied by the route guard and land at their own role root, but no specific denial message or original destination survives. This is a navigation/UX gap, not evidence of backend authorization bypass.

### Phase 6B dependency

The route guards and session-scoped route markers depend on the current `mobile/src/features/auth/session-store.ts` behavior through buyer, agent, and Care session adapters. Phase 6B has not received external sign-off; this audit treats that code as unverified context and does **not** approve it. The conclusions above are limited to current source wiring and backend guards. No Phase 6B file was modified.

## 7. Private-location browser handoff

**Status: source-confirmed safe browser handoff; no native destination; runtime not device-tested.**

Data flow:

1. Native agent tools request a recipient-bound share and pass only the backend-returned `shareUrl` plus expiry to the OS share sheet (`mobile/src/components/agent/Tools.tsx:58-63`; API `mobile/src/features/agent/api.ts:68-72`). Exact coordinates/address are not embedded in the shared message.
2. Backend permits share management only to agent/admin roles (`backend/src/modules/properties/properties.controller.ts:112-162`), requires an active published available property and published advertisement, resolves a registered buyer, stores a token hash, and returns `/shared-location#token=<opaque-token>` (`backend/src/modules/properties/properties.service.ts:815-910`).
3. The website reads a strictly shaped 43-character URL-safe token from the fragment, stores it temporarily in `sessionStorage` for sign-in, removes it from the address bar before access, and calls the authenticated access endpoint (`frontend/src/app/(public)/shared-location/shared-location-client.tsx:40-107,119-135`).
4. Backend access returns 404 unless the token exists, is unrevoked/unexpired, belongs to the current buyer, the listing remains live, and the current advertisement publication matches the issuance (`backend/src/modules/properties/properties.service.ts:945-1013`). Exact location is returned only after those checks (`:1015-1032`).
5. Native public property details show approximate locality only and explicitly say to confirm the entrance when authorized (`mobile/src/app/property/[id].tsx:298-316`).

Because native has no `/shared-location` route and HTTPS is not associated, the current shared URL stays in the browser. Recommended policy: explicitly keep `/shared-location` outside any initial App Link path allowlist. Do not translate its fragment into query parameters, logs, analytics, navigation state persisted to disk, or public caches. A native recipient screen would require separate security review and approval.

## 8. Recommended fixes — not implemented

Recommended order:

1. **Approve one canonical route contract.** Treat website URLs as the durable external contract. Define explicit mappings for public, buyer, Care, technician, agent, auth, and browser-only paths. Mark `/maintenance`, `/shared-location`, admin, and Care Ops as browser-only unless equivalent native screens are separately approved.
2. **Add pure inbound normalization before Android association.** Parse property/agent slug-ID with the same rules as the website; resolve agency slugs deliberately; preserve supported property search queries; reject malformed, array-valued, ambiguous, or unsupported parameters. Never guess an ID from arbitrary text.
3. **Add authenticated pending-destination restoration.** Store only a sanitized route descriptor long enough to complete sign-in. After backend-verified role/session restoration, validate the ID and create the current `buyerSession`, `careSession`, or `agentSession` marker internally. Do not accept a marker from a durable external URL. Add an explicit wrong-role outcome.
4. **Add narrowly scoped Android App Links.** Add exact HTTPS host/path filters with `autoVerify`, publish a correct `/.well-known/assetlinks.json` for `com.gharsafar.app` and all approved signing fingerprints, and ensure source/deployed canonical host agreement. Avoid a broad catch-all while unsupported/private browser-only routes exist.
5. **Replace only confirmed stale M2 handoffs.** Wire Property Care, buyer notifications, and complete-agent listing creation through existing role-safe routes; remove Property Care from buyer “Coming soon.” Preserve honest legal/unpublished placeholders.
6. **Add missing optional detail actions** for agency listing and requirement property rows after UX approval.
7. **Run signed-build Android verification.** Test cold and warm HTTPS/custom-scheme intents, browser fallback, invalid routes, auth return, wrong-role behavior, account changes, expired sessions, back stack, and `/shared-location` exclusion on a real device/emulator. This step is mandatory before claiming deep-link readiness.

## 9. Regression test plan

1. **Configuration/static association tests**
   - Assert exact HTTPS host, scheme, approved path prefixes, `BROWSABLE`/`DEFAULT`, and `autoVerify` in Expo config and generated manifest.
   - Validate `assetlinks.json` JSON, package `com.gharsafar.app`, relation, content type, HTTPS availability, and each release signing fingerprint.
   - Assert browser-only paths are not claimed.

2. **Public URL normalization tests**
   - Property/agent: canonical slug-ID, legacy bare ID, stale slug, uppercase ID, percent encoding, malformed/short/extra IDs, array values.
   - Agency: canonical slug, non-Latin name fallback, duplicate slugs, unknown slug, exact-name encoding.
   - Project and property-list filters: matching slug/query semantics and invalid query fallback.

3. **Protected mapping tests**
   - Every website buyer/Care/technician/agent path maps to the correct native `view` only after session/role verification.
   - Signed-out links resume after successful login; cancellation and failed login do not expose the target.
   - Buyer, agent, technician, and incomplete-agent matrices deny every other role and preserve the correct home/denial route.
   - External `buyerSession`, `careSession`, and `agentSession` values are ignored/rejected; the adapter creates the current marker.
   - Missing/invalid/foreign IDs show safe errors and backend 403/404 cannot reveal another record.

4. **M2 UI tests**
   - Home Maintenance, buyer Care entry, buyer notification bell, Home Post Property/Add Property, and footer Post Free Listing exercise signed-out, buyer, complete agent, incomplete agent, and technician cases.
   - Assert implemented features do not render `LaterNotice`; assert legal/unpublished placeholders remain unchanged.
   - Assert agency/requirement property rows open the intended public detail only when UX approves the action.

5. **Device/runtime tests**
   - `adb` HTTPS App Link tests for cold start and an already-running app, including back behavior.
   - Custom scheme equivalence and invalid path/not-found behavior.
   - Verified host, unverified host, app absent, and browser fallback.
   - Confirm `/shared-location#token=...` stays in the browser and never appears in native logs/analytics/navigation persistence.

Existing tests cover internal route builders and guarded destinations, not Android association: `mobile/test/phase-1-discovery.test.cjs:56-57`, `phase-2-property-details.test.cjs:154-155`, `phase-2-contact-analytics.test.cjs:165-186`, `phase-3f-buyer.test.cjs:336-341`, and `phase-5-care.test.cjs:99`. No existing test was found for HTTPS intent filters, `assetlinks.json`, cold/warm link handling, or the complete website-to-native matrix.

## 10. Confirmed findings versus assumptions

### Confirmed from current source

- Route files, route builders, supported query parameters, identifier validation, role guards, session-marker checks, backend guards, custom scheme, missing HTTPS filter, repository absence of `assetlinks.json`, placeholder entry points, and the browser private-location flow.

### Inferred but not device-verified

- That a correctly formed `gharsafar://` route will cold/warm navigate exactly as expected in the installed signed artifact. This follows standard Expo Router structure but requires device evidence.
- Exact default not-found UI/back behavior for unmatched custom-scheme paths.

### Unverified external/deployment state

- Live `assetlinks.json` availability/content, release certificate fingerprints, deployed canonical host equality, OS domain-verification state, Play-installed manifest, and any reverse proxy/path behavior. The live host was inaccessible through the available web inspection tool. No absence claim is made for deployed infrastructure.

## 11. Explicitly out of scope

- Implementing routes, adapters, intent filters, `assetlinks.json`, authentication return state, placeholder rewiring, or tests.
- Phase 6B approval/correction, Phase 6C modification, Phase 6E/6F, backend/website/API/database/business-rule changes.
- Public native `/maintenance` parity, native private-location recipient UI, admin/Care Ops native routes, and product decisions for `/agent/calls`.
- Dependency/environment changes, APK builds, Android device/emulator tests, deployment, database work, account/test-data creation, staging, commits, or pushes.

## 12. Validation, files inspected, and working tree

### Validation performed

- Read-only route/file searches with `rg` and line-numbered source inspection.
- Repository-wide `assetlinks.json` filename search: **0 source files found**.
- Official Expo SDK 58 route/App Link requirements reviewed at the linked Expo documentation pages.
- `git diff --check`: **passed with no output** before report creation.
- Tests/typecheck: **not run**. This audit did not change executable code, and no device/build behavior can be established by the existing source-level tests. No build, APK, deployment, database operation, or device test was run.

### Directly inspected project files

Configuration and native shell:

- `mobile/app.json`
- `mobile/app.config.ts`
- `mobile/package.json`
- `mobile/android/app/src/main/AndroidManifest.xml`
- `mobile/android/app/src/main/java/com/gharsafar/app/MainActivity.kt`

Native routes and route/security helpers:

- `mobile/src/app/_layout.tsx`
- `mobile/src/app/index.tsx`
- `mobile/src/app/properties.tsx`
- `mobile/src/app/property/[id].tsx`
- `mobile/src/app/agents/index.tsx`
- `mobile/src/app/agents/[id].tsx`
- `mobile/src/app/agencies/index.tsx`
- `mobile/src/app/agencies/profile.tsx`
- `mobile/src/app/projects/index.tsx`
- `mobile/src/app/projects/[slug].tsx`
- `mobile/src/app/buyer/index.tsx`
- `mobile/src/app/agent/index.tsx`
- `mobile/src/app/agent/profile-completion.tsx`
- `mobile/src/app/care/index.tsx`
- `mobile/src/app/technician/index.tsx`
- `mobile/src/app/coming-later.tsx`
- `mobile/src/features/auth/roles.ts`
- `mobile/src/features/auth/session-store.ts` (context only; not approved)
- `mobile/src/features/marketplace/routes.ts`
- `mobile/src/features/marketplace/search.ts`
- `mobile/src/features/marketplace/api.ts`
- `mobile/src/features/marketplace/later.ts`
- `mobile/src/features/property-details/presentation.ts`
- `mobile/src/features/property-details/contact-actions.ts`
- `mobile/src/features/buyer/routes.ts`
- `mobile/src/features/buyer/session.ts`
- `mobile/src/features/buyer/messaging.ts`
- `mobile/src/features/buyer/notifications.ts`
- `mobile/src/features/property-care/session.ts`
- `mobile/src/features/property-care/request-draft.ts`
- `mobile/src/features/agent/session.ts`
- `mobile/src/features/agent/api.ts`

Native navigation/UI components:

- `mobile/src/components/marketplace/DiscoveryScreen.tsx`
- `mobile/src/components/marketplace/PropertyListCard.tsx`
- `mobile/src/components/marketplace/DiscoveryCards.tsx`
- `mobile/src/components/marketplace/HomeHero.tsx`
- `mobile/src/components/marketplace/HomeSections.tsx`
- `mobile/src/components/marketplace/SiteFooter.tsx`
- `mobile/src/components/LaterNotice.tsx`
- `mobile/src/components/RolePlaceholder.tsx`
- `mobile/src/components/buyer/BuyerDashboard.tsx`
- `mobile/src/components/buyer/BuyerListings.tsx`
- `mobile/src/components/buyer/BuyerConversation.tsx`
- `mobile/src/components/buyer/BuyerRequirements.tsx`
- `mobile/src/components/buyer/BuyerNotifications.tsx`
- `mobile/src/components/property-care/CareWorkspace.tsx`
- `mobile/src/components/property-care/CareNotifications.tsx`
- `mobile/src/components/technician/TechnicianWorkspace.tsx`
- `mobile/src/components/agent/AgentWorkspace.tsx`
- `mobile/src/components/agent/Tools.tsx`

Website route/config/guard sources:

- `frontend/next.config.ts`
- `frontend/src/lib/seo/site.ts`
- `frontend/src/lib/seo/slug.ts`
- `frontend/src/lib/seo/listing-search.ts`
- `frontend/src/app/sitemap.ts`
- `frontend/src/app/(public)/property/[id]/page.tsx`
- `frontend/src/app/(public)/agents/[id]/page.tsx`
- `frontend/src/app/(public)/agencies/[slug]/page.tsx`
- `frontend/src/app/(public)/agencies/agencies-client.tsx`
- `frontend/src/app/(public)/projects/[slug]/page.tsx`
- `frontend/src/app/(public)/properties/properties-client.tsx`
- `frontend/src/app/(public)/shared-location/page.tsx`
- `frontend/src/app/(public)/shared-location/shared-location-client.tsx`
- Buyer pages under `frontend/src/app/(dashboard)/buyer/`
- Care pages under `frontend/src/app/care/`
- Technician pages under `frontend/src/app/(dashboard)/technician/`
- Agent pages under `frontend/src/app/(dashboard)/agent/`
- `frontend/src/components/buyer/BuyerAccessGuard.tsx`
- `frontend/src/components/care/CareAccessGate.tsx`
- `frontend/src/components/technician/TechnicianShell.tsx`
- `frontend/src/components/crm/AgentAccessGuard.tsx`
- `frontend/src/lib/property-care-services.ts`
- `frontend/src/components/maintenance/customer/CustomerMaintenanceRequestForm.tsx`

Backend authorization/private-location sources:

- `backend/src/modules/properties/properties.controller.ts`
- `backend/src/modules/properties/properties.service.ts`
- `backend/src/modules/buyer/buyer.controller.ts`
- `backend/src/modules/requirements/buyer-requirements.controller.ts`
- `backend/src/modules/requirements/agent-requirements.controller.ts`
- `backend/src/modules/maintenance/customer-maintenance.controller.ts`
- `backend/src/modules/maintenance/technician-jobs.controller.ts`

Relevant tests inspected:

- `mobile/test/phase-1-discovery.test.cjs`
- `mobile/test/phase-2-property-details.test.cjs`
- `mobile/test/phase-2-contact-analytics.test.cjs`
- `mobile/test/phase-3f-buyer.test.cjs`
- `mobile/test/phase-5-care.test.cjs`
- `mobile/test/fixtures/phase-4-protected.json`

### File changes and Git status

- Initial `git status --short`: `?? mobile/`.
- The entire pre-existing `mobile/` directory is untracked, so Git cannot provide granular pre/post evidence inside it.
- Before creating this report, a read-only aggregate SHA-256 over **678** application source, test, Android source, and manifest/package/config files across `mobile`, `frontend`, and `backend` was recorded as `42C281D173417B7356B1D468E2028F32399DD127138F3E676F5DF49219363520`. The report itself is outside that audited set.
- **Created:** `mobile/PHASE_6D_NAVIGATION_AUDIT.md`.
- **Modified:** no pre-existing file.
- Post-report aggregate over the same **678** audited files: `42C281D173417B7356B1D468E2028F32399DD127138F3E676F5DF49219363520` — identical to the pre-report value.
- Final `git status --short`: `?? mobile/` (unchanged at Git's available granularity).
- Final tracked `git diff --check`: passed with no output. Report trailing-whitespace scan: **0 matches**.
- No application source, test, fixture, configuration, dependency, backend, website, or database file was modified.

## 13. Final audit verdict

Phase 6D should not proceed to implementation until the external URL matrix and browser-only exclusions are explicitly approved. Implementation priority is: canonical parsing and protected return-flow design first; narrow App Link association second; M2 entry rewiring third; signed-build device verification last. Do not begin Phase 6E or 6F from this report.

