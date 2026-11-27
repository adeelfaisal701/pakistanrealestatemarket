# Ghar Safar Android App — Project Handover & Status Audit

**Audit date:** 2026-11-16
**Scope:** Read-only source, Git, configuration, local-runtime, and available session-history review.
**Change boundary:** This report is the only project file created for this audit. No application source, configuration, database, environment setting, or project setting was changed.

## Evidence and confidence

- **Verified in this audit:** current files/configuration, Git state, installed primary package versions, mobile TypeScript check, local listener/health responses, and generated Android manifest.
- **Not verified:** earlier Antigravity/device test results, EAS cloud build history, live database identity/permissions/indexes, and workflows requiring an Android device or emulator.
- Earlier session records available to this audit had no transcript or test output. They cannot substantiate the requested recent Phase 3 test results.
- Tests and operations are not inferred from source code. Where no execution evidence exists, the item is explicitly marked **pending** or **not verified**.

## 1. Project overview

### Repository and architecture

The Git repository root is `C:\Projects\pakistanrealestatemarket`. The repository contains separate applications:

- `mobile/`: standalone Expo / React Native native app. Its application code is under `mobile/src/`; it has its own `package.json`, lockfile, environment files, assets, and EAS configuration.
- `frontend/`: separate Next.js web application.
- `backend/`: separate NestJS API, using MongoDB/Mongoose.

The mobile app follows Expo Router file-based routing:

```text
mobile/
  app.json, app.config.ts, eas.json
  src/
    app/                  routes/screens and root layout
    components/
      auth/               shared sign-in UI
      marketplace/        home, discovery, cards, footer, remote images
      ui/                 shared native controls
    config/               public runtime API configuration
    features/
      auth/               API, roles, validation, session state
      marketplace/        API, formatting, filters, later-phase routing
    lib/                  API client, image URLs, query client, secure storage
    theme/                design tokens
    types/                API/domain types
  assets/
  android/                locally present generated native project; Git-ignored
```

### Technology and dependencies

Versions declared in `mobile/package.json`; installed versions confirmed for Expo, React Native, Expo Router, and TypeScript:

| Component | Version |
|---|---:|
| Expo SDK / `expo` | 58.0.25 installed (`~58.0.25` declared) |
| React Native | 0.88.1 installed |
| Expo Router | 58.0.31 installed (`~58.0.31` declared) |
| React | 19.3.0 declared |
| TypeScript | 6.0.3 installed (`~6.0.3` declared) |
| Package version | 1.0.0 |

Other declared runtime dependencies include TanStack React Query, Axios, Zustand, Expo build properties / constants / font / image picker / linking / secure store / status bar, Plus Jakarta Sans Google Fonts, React Native safe-area context / screens / SVG, and Lucide React Native icons. `react-dom` is also declared. The lockfile is present. A full `npm ls` audit was not run.

### Android identity and EAS project

From `app.json`:

- App name: **Ghar Safar**
- Slug: `ghar-safar`
- App version: `1.0.0`
- Android package: `com.gharsafar.app`
- URL scheme: `gharsafar`
- Orientation: portrait; typed Expo Router routes enabled.

### API architecture and connection

The mobile app uses Axios with the absolute `EXPO_PUBLIC_API_BASE_URL`, including `/api/v1`; requests have a 15-second timeout and attach a stored bearer token. Responses are normalized to the backend envelope. The backend sets the global prefix to `/api/v1`.

The mobile app's current ignored `.env` has the public API base `http://10.0.2.2:5100/api/v1`; the same emulator URL appears in `.env.example` and the `mobile-test-apk` EAS profile. `10.0.2.2` is the Android emulator host alias for the development computer, not a physical-device address. The `mobile-test-apk` profile also sets `EXPO_PUBLIC_ALLOW_LOCAL_HTTP_API=1`; `app.config.ts` enables Android cleartext traffic only for that named EAS profile. The API configuration rejects non-HTTPS release URLs except the explicitly allowed local test hosts/profile.

The backend's checked local `PORT` value is **5000**, and backend source defaults to 5000. During this audit port 5000 was not listening; port **5100** was listening under a `node` process. Both health routes at port 5100 returned 200. This is a material configuration mismatch: the mobile app points at 5100 while `backend/.env` specifies 5000. The listening process was not identified beyond its process name, so it is **not verified** that it is the intended isolated mobile-test backend.

### Development, tests, and build profiles

Mobile package scripts:

- `npm run start` — `expo start`
- `npm run android` — `expo run:android`
- `npm run typecheck` — `tsc --noEmit`
- `npm run doctor` — `npx expo-doctor`

There is **no mobile `test`, lint, build, preview, or production script** in `mobile/package.json`. The only EAS build profile in `eas.json` is `mobile-test-apk`: internal distribution, `developmentClient: false`, Android APK, and the local emulator API URL. There are no separate development, preview, or production EAS profiles in that file.

## 2. Phase-by-phase progress

“Files” below means current source/configuration relevant to the phase, not a Git diff: at audit start the entire `mobile/` directory was untracked, so Git cannot establish per-file authorship or change dates. No phase-specific automated tests were found under `mobile/`.

### Phase 1 — Native Android Foundation

- **Status:** **Conditionally complete** — Expo app structure/configuration exists; a verified device build/run is missing.
- **Implemented:** Expo Router entry/layout, app identity and assets, theme/fonts, TanStack Query provider, native SecureStore dependency, Android manifest, and an EAS test APK profile.
- **Relevant files:** `app.json`, `app.config.ts`, `eas.json`, `package.json`, `tsconfig.json`, `src/app/_layout.tsx`, `src/theme/tokens.ts`, `assets/`, and locally present `android/`.
- **Tests actually run:** mobile `npm run typecheck` — **PASS**, exit code 0.
- **Not tested:** Expo Doctor, Metro startup, emulator/device launch, native build, release/APK build, install, or permissions on a device.
- **Known limitations:** Java, `adb`, Gradle, and `eas` commands were unavailable on PATH during this audit. No APK was found under `mobile/android/app/build/outputs`.

### Phase 2 — Authentication

- **Status:** **Conditionally complete** — sign-in/registration and session logic are wired in source; end-to-end account flows are untested.
- **Implemented:** buyer and Property Care registration forms, real-estate and care sign-in screens, invite-only agent registration screen, agent sign-in entry, API calls, backend-profile role verification, SecureStore token persistence, session restore, sign-out, agent profile completion, and role-based protected routes.
- **Relevant files:** `src/app/login.tsx`, `register.tsx`, `agent-register.tsx`, `agent-sign-in.tsx`, `care-login.tsx`, `care-register.tsx`, `agent-required.tsx`, `agent/profile-completion.tsx`, `src/components/auth/RealEstateLoginForm.tsx`, `src/features/auth/*`, `src/lib/secure-storage.ts`, and `src/app/_layout.tsx`.
- **Tests actually run:** no authentication tests or device flows. TypeScript check passed.
- **Not tested:** successful/failed login and registration, backend role enforcement, token persistence after force-stop/restart, expired-token handling, role redirects, agent avatar upload, and sign-out persistence.
- **Known limitations:** admin accounts are intentionally web-only in role mapping; the buyer, agent, care, and technician landing screens remain placeholders (see later phases).

### Phase 3 — Buyer Home & Property Discovery

- **Status:** **In progress** — substantial source implementation and requested parity wiring are present, but none of the requested UI/runtime regressions can be verified without a test run.
- **Implemented:** public marketplace home, featured agents/agencies/projects, popular locations, search entry, public properties list, filters, sort, server pagination, refresh/error handling, cards, footer, agency-name link, image URL normalization and image fallbacks.
- **Relevant files:** `src/app/index.tsx`, `home.tsx`, `properties.tsx`, `src/components/marketplace/*`, `src/features/marketplace/api.ts`, `search.ts`, `src/lib/api-client.ts`, `media-url.ts`, and marketplace types.
- **Tests actually run:** no Home/Properties regression suite exists in the mobile package. No manual app test was performed. TypeScript check passed but is not a UI regression test.
- **Not tested:** every parity item listed in §3, including external link launches, app restart, image network success/failure, filter results, pagination, and signed-in behavior.
- **Known limitations:** property cards navigate to a Phase 4 placeholder; save actions and some directory/project destinations intentionally lead to “coming later” notices.

### Phase 4 — Property Details & Buyer Actions

- **Status:** **Not started** beyond route/entry-point scaffolding.
- **Implemented:** property cards pass `id` and `title` to `/property/[id]`; save-property and save-search entry points are present.
- **Relevant files:** `src/app/property/[id].tsx`, `src/components/marketplace/PropertyListCard.tsx`, `src/features/marketplace/later.ts`, `src/app/coming-later.tsx`.
- **Tests actually run:** none specific to Phase 4.
- **Not tested / incomplete:** real property details, contact/WhatsApp/call actions and analytics, save-property, save-search, and property-detail navigation beyond the placeholder.
- **Known limitation:** the property entry screen intentionally renders a later-phase notice, not property details.

### Phase 5 — Buyer Account & Personal Workflows

- **Status:** **Not started** beyond authentication routing and placeholder.
- **Implemented:** buyer role is routed to a buyer landing route; a notifications placeholder destination is registered.
- **Relevant files:** `src/app/buyer/index.tsx`, `src/components/RolePlaceholder.tsx`, `src/features/auth/roles.ts`, `src/features/marketplace/later.ts`.
- **Tests actually run:** none specific to Phase 5.
- **Not tested / incomplete:** buyer dashboard, saved properties/searches, inquiries, alerts/notifications, profile/account settings, and personalized workflows.
- **Known limitation:** `buyer/index.tsx` renders `RolePlaceholder`, not a buyer dashboard.

### Phase 6 — Agent Dashboard & Listing Workflows

- **Status:** **Not started** beyond authentication/profile-completion and guarded placeholders.
- **Implemented:** agent role routing, agent profile completion, an account-required denial screen, and footer post-listing role checks.
- **Relevant files:** `src/app/agent/index.tsx`, `agent/profile-completion.tsx`, `agent-required.tsx`, `agent-sign-in.tsx`, `agent-register.tsx`, `src/components/RolePlaceholder.tsx`, `src/components/marketplace/SiteFooter.tsx`.
- **Tests actually run:** none specific to Phase 6.
- **Not tested / incomplete:** CRM dashboard, properties/listing CRUD, leads, conversations, analytics, agent directory, and end-to-end profile completion.
- **Known limitation:** `agent/index.tsx` renders `RolePlaceholder`; posting a listing routes to a later-phase notice after account checks.

### Phase 7 — Technician & Property Care

- **Status:** **Not started** beyond care authentication and route placeholders.
- **Implemented:** Property Care login/registration entry points and buyer/technician role routes.
- **Relevant files:** `src/app/care-login.tsx`, `care-register.tsx`, `care/index.tsx`, `technician/index.tsx`, `src/types/maintenance.ts`, `src/features/auth/*`.
- **Tests actually run:** none specific to Phase 7.
- **Not tested / incomplete:** service catalog, maintenance requests, technician workflows, assignment/status updates, and care-specific account features.
- **Known limitation:** the care and technician landing routes render `RolePlaceholder`.

### Phase 8 — Notifications & Shared Features

- **Status:** **Not started** for notifications; shared UI primitives exist.
- **Implemented:** common buttons/fields/notices, query client, footer, refresh controls, and a later notice for buyer notifications. No push-notification dependency or functioning notification workflow is configured.
- **Relevant files:** `src/components/ui/*`, `src/components/marketplace/SiteFooter.tsx`, `src/lib/query-client.ts`, `src/features/marketplace/later.ts`, `src/app/coming-later.tsx`.
- **Tests actually run:** none specific to Phase 8.
- **Not tested / incomplete:** notification list/read state, push registration/delivery, and cross-feature notification behavior.
- **Known limitation:** the notification destination is a placeholder.

### Phase 9 — Integration & Feature Parity Testing

- **Status:** **Not started / unverified.**
- **Implemented:** code comments identify several intended website parity points; no mobile automated test suite is declared or present in the listed source files.
- **Relevant files:** marketplace, auth, API, and route files referenced above.
- **Tests actually run:** only the global mobile TypeScript check; no parity, component, integration, E2E, or manual-device test.
- **Not tested:** all workflows requiring API-backed interaction or native UI.
- **Known limitation:** prior Antigravity test output is unavailable in the session history accessible to this audit. No background test was available to read.

### Phase 10 — Security, Performance & Final Polish

- **Status:** **In progress at source level; dedicated review and runtime validation are pending.**
- **Implemented:** SecureStore for session tokens; profile revalidation on restore; protected route groups; backend-role-derived navigation; release URL validation; profile-gated cleartext HTTP; fixed allowlist for footer external URLs; media URL scheme/path validation; React Query caching and list windowing.
- **Relevant files:** `src/config/env.ts`, `src/lib/secure-storage.ts`, `src/lib/api-client.ts`, `src/lib/media-url.ts`, `src/features/auth/session-store.ts`, `src/app/_layout.tsx`, `src/components/marketplace/SiteFooter.tsx`, `src/app/properties.tsx`.
- **Tests actually run:** TypeScript check only. No security, performance, accessibility, or network-failure test.
- **Not tested:** production build configuration, full merged permissions, deep links, device storage/backup behavior, cold-start performance, list/image performance, and production HTTPS setup.
- **Known risks:** generated manifest currently includes permissions described in §6; review necessity before any release. The test/production EAS configuration and destination database have not been independently validated.

### Phase 11 — Final Android Build & Release

- **Status:** **Not started.**
- **Implemented:** a single internal APK profile exists; app identity is configured.
- **Relevant files:** `eas.json`, `app.config.ts`, `app.json`, and locally present generated `android/`.
- **Tests/builds actually run:** no Android export, native build, EAS build, install, signing check, or release test. No APK was found in the local Android output directory; EAS CLI is not on PATH.
- **Not tested / incomplete:** release profile, production API endpoint, signing/distribution, Play Store metadata, install/upgrade, release smoke tests, and build/release documentation.
- **Known limitation:** the only configured EAS profile points to the local emulator test backend over HTTP and is not a production release configuration.

## 3. Phase 3 — exact source status and pending regression results

The app's Phase 3 source wiring is present as follows. **None of these UI/device behaviors have a verified pass result.**

| Requested check | Source evidence / exact behavior | Result |
|---|---|---|
| Footer on Home | `MarketplaceHome` renders `SiteFooter`; its back-to-top callback scrolls the home `ScrollView`. | **Code present; runtime pending** |
| Footer on Properties | Properties `FlatList` renders `SiteFooter` in its footer; callback scrolls the list to offset 0. | **Code present; runtime pending** |
| Footer external links | Fixed phone, mail, and WhatsApp URLs pass through an allowlist and `Linking.openURL`; rejected links do nothing and open failures show an alert. Legal/agency links route to “coming later”; social icons are explicitly non-links. | **Code present; device/app launch pending** |
| Featured Agent agency-name link | Separate inner pressable routes to `laterHref('agency-profile', agencyName)`, which opens the later notice rather than a real agency page. | **Navigation code present; tap test pending; destination incomplete** |
| Agent CRM account-required screen | `agent-required` redirects signed-out users to `/login`, sends agents to `/agent` or profile completion, and gives other signed-in roles an account-required message with sign-in/register actions. | **Code present; role-flow test pending** |
| Agent sign-in and register navigation | Sign-in uses the shared real-estate login form and returns to `/` after sign-in. Registration is invite-only; the account-required screen signs out before navigating to `/agent-register`. | **Code present; end-to-end test pending** |
| Sign-out after app restart | Session data uses Expo SecureStore; sign-out deletes token/user/area, and startup verifies a stored token against `/users/profile`. | **Intended behavior in source; device restart test pending** |
| Image URL normalization | API response interceptor normalizes loopback/private-network property-image URLs; `mediaUrl` resolves allowed relative API paths and rejects unsafe values. | **Code present; unit/network test pending** |
| Image loading and fallback | `RemoteImage` renders a native `Image`; `onError` switches to the supplied fallback or text. Missing/invalid URL uses the empty fallback. | **Code present; image/network test pending** |
| Home regression tests | No mobile test script or Home test file was found. | **Not run; no suite found** |
| Properties regression tests | No mobile test script or Properties test file was found. | **Not run; no suite found** |
| Filters and pagination | Search form builds server query parameters, validates numeric fields, resets to page 1 on apply, keeps last successful results on fetch errors, and renders numbered/previous/next pagination from response metadata. | **Code present; API/UI result pending** |
| Property card navigation | Card routes to `/property/[id]` with property `id` and `title`; destination is a Phase 4 later notice. | **Route wiring present; details feature incomplete; tap test pending** |
| Signed-in buyer behavior | Root entry redirects a signed-in buyer to `/buyer` (or `/care` for the care area); buyer route is a `RolePlaceholder`. The public `/home` route is separately declared. | **Code present; account behavior pending; buyer dashboard incomplete** |
| Latest background test results | Accessible earlier session records had empty transcripts; no active test result was available. | **No verifiable historical result; pending** |

**Current Phase 3 regression result:** no requested UI regression is marked PASS. The only code validation completed was the TypeScript check, which does not establish UI or backend parity.

## 4. Exact Git and code state

### Git snapshot before report creation

- Branch: `main`
- Latest commit: `c797a09c894d56db2ac440c0ade4b0277dd761e4` — `Add creation`
- Git status before this report: `?? mobile/`
- Tracked mobile files: **0**
- Visible Git-untracked files under `mobile/`: **85**
- Tracked modified/deleted files: **none**
- Changes outside `mobile/`: **none reported by `git status`**

The mobile files were already untracked before this audit. The list below records that baseline; it does not assert that this audit created those files. This report is the only file added by this audit.

### Complete visible Git-untracked mobile file list at audit start

```text
mobile/.claude/settings.json
mobile/.env.example
mobile/.gitignore
mobile/AGENTS.md
mobile/LICENSE
mobile/app.config.ts
mobile/app.json
mobile/assets/android-icon-background.png
mobile/assets/android-icon-foreground.png
mobile/assets/android-icon-monochrome.png
mobile/assets/favicon.png
mobile/assets/ghar-safar-logo.png
mobile/assets/icon.png
mobile/assets/marketplace/icons/apartments.png
mobile/assets/marketplace/icons/commercial.png
mobile/assets/marketplace/icons/houses.png
mobile/assets/marketplace/icons/plaza.png
mobile/assets/marketplace/icons/plots.png
mobile/assets/marketplace/icons/shops.png
mobile/assets/marketplace/islamabad.jpg
mobile/assets/marketplace/karachi.jpg
mobile/assets/marketplace/lahore.jpg
mobile/assets/marketplace/mobile-hero.png
mobile/assets/marketplace/rawalpindi.jpg
mobile/assets/splash-icon.png
mobile/eas.json
mobile/package-lock.json
mobile/package.json
mobile/src/app/_layout.tsx
mobile/src/app/agent-register.tsx
mobile/src/app/agent-required.tsx
mobile/src/app/agent-sign-in.tsx
mobile/src/app/agent/index.tsx
mobile/src/app/agent/profile-completion.tsx
mobile/src/app/buyer/index.tsx
mobile/src/app/care-login.tsx
mobile/src/app/care-register.tsx
mobile/src/app/care/index.tsx
mobile/src/app/coming-later.tsx
mobile/src/app/home.tsx
mobile/src/app/index.tsx
mobile/src/app/login.tsx
mobile/src/app/properties.tsx
mobile/src/app/property/[id].tsx
mobile/src/app/register.tsx
mobile/src/app/technician/index.tsx
mobile/src/components/LaterNotice.tsx
mobile/src/components/RolePlaceholder.tsx
mobile/src/components/auth/RealEstateLoginForm.tsx
mobile/src/components/marketplace/HomeHero.tsx
mobile/src/components/marketplace/HomeSections.tsx
mobile/src/components/marketplace/MarketplaceHome.tsx
mobile/src/components/marketplace/PagedCarousel.tsx
mobile/src/components/marketplace/PropertyListCard.tsx
mobile/src/components/marketplace/RemoteImage.tsx
mobile/src/components/marketplace/SiteFooter.tsx
mobile/src/components/ui/AuthScreen.tsx
mobile/src/components/ui/Button.tsx
mobile/src/components/ui/Field.tsx
mobile/src/components/ui/Notice.tsx
mobile/src/components/ui/Segmented.tsx
mobile/src/components/ui/SelectField.tsx
mobile/src/config/env.ts
mobile/src/features/auth/api.ts
mobile/src/features/auth/roles.ts
mobile/src/features/auth/session-store.ts
mobile/src/features/auth/types.ts
mobile/src/features/auth/validation.ts
mobile/src/features/marketplace/api.ts
mobile/src/features/marketplace/format.ts
mobile/src/features/marketplace/later.ts
mobile/src/features/marketplace/search.ts
mobile/src/lib/api-client.ts
mobile/src/lib/media-url.ts
mobile/src/lib/query-client.ts
mobile/src/lib/secure-storage.ts
mobile/src/theme/tokens.ts
mobile/src/types/admin.ts
mobile/src/types/crm.ts
mobile/src/types/development-project.ts
mobile/src/types/index.ts
mobile/src/types/maintenance.ts
mobile/src/types/marketplace.ts
mobile/src/types/property.ts
mobile/tsconfig.json
```

### Ignored/local files and environment-specific values

- `mobile/.env` exists and is Git-ignored. Only its public API base was read; no secret values were read or printed.
- `mobile/node_modules/`, `.expo/`, and the generated `mobile/android/` directory are present and ignored. `mobile/android/app/src/main/AndroidManifest.xml` was read for permission inventory.
- No mobile test scripts or test files appear in the visible mobile source inventory. No ad hoc project test script or project temporary file was created.
- Local/emulator values appear in `mobile/.env`, `.env.example`, `eas.json`, `app.config.ts`, and `src/config/env.ts`. The footer contains fixed phone/email/WhatsApp contact URIs in `src/components/marketplace/SiteFooter.tsx`. The mobile code also contains the public `/api/v1` route references.
- The attempted root-level `npm run typecheck` (see §5) emitted an npm error log outside the repository at `C:\Users\faisa\AppData\Local\npm-cache\_logs\`; it did not modify project files.

## 5. Backend, database, and safety state

### Backend and health

- Backend source global API prefix: `/api/v1`.
- Backend source default port: **5000**. `backend/.env` explicitly sets `PORT=5000`.
- Mobile emulator API configuration: **`http://10.0.2.2:5100/api/v1`**.
- During this audit, port 5100 was listening under a `node` process; port 5000 was not listening.
- Read-only local requests during the audit:
  - `GET http://127.0.0.1:5100/api/v1/health/live` → **200**, `status: ok`.
  - `GET http://127.0.0.1:5100/api/v1/health/ready` → **200**, `status: ok`, `database: available`.
- The health response verifies that a database answered the local service's readiness ping; it does **not** identify the database, prove it is dedicated to mobile testing, or verify its user's restrictions.
- Backend readiness source returns 503 if Mongo is disconnected/unavailable or its ping fails/times out. The ping timeout is 2 seconds. The reported intermittent 503 is consistent with that behavior, but the root cause and frequency were not diagnosed. The current check returned 200.

### MongoDB, collections, indexes, and uploads

- Backend code uses MongoDB/Mongoose. The backend `.env.example` and configuration source show a local fallback database name `pak_real_estate`; that is **not evidence** of the database currently connected to port 5100.
- The current Mongo connection URI was deliberately not read because it may contain credentials. Consequently, the current database name, restricted test-user arrangement, and database ownership are **not verified**.
- Schemas and index definitions exist in backend feature modules, and explicit migration tooling exists. No live collection/index inventory was queried. Current database collection/index baseline is **not verified**.
- The backend upload directory currently contains `mobile-test/`, `promo-media/`, and `property-images/`. Source configuration uses filesystem-backed property images; the actual configured storage path was not independently confirmed.
- No database writes, account creation, migrations, index changes, or data modifications were performed as part of this audit. Only read-only local health GETs were made. Previous external/manual testing history was not available, so this statement does not certify historical activity outside this audit.

### Production and user-data safety

For **this audit**, no production backend or hosting endpoint was directly accessed or modified, and no Railway/Vercel deployment, website, or user data was changed. The only network requests were read-only health requests to loopback port 5100. Because the backing database identity of that local service is unknown, this audit cannot certify that its health ping was isolated from production data; no database write was issued. No deployment, migration, provisioning, or test-account creation was run. Prior external activity could not be verified from the accessible session history.

## 6. APK and build configuration

- EAS profile present: `mobile-test-apk` only. It is an **internal-distribution APK**, not a development client, and sets the local emulator HTTP URL plus the local-HTTP opt-in.
- `app.config.ts` enables cleartext traffic only when `EAS_BUILD_PROFILE=mobile-test-apk`; release configuration otherwise requires HTTPS.
- **Last successful APK build:** unknown / not verifiable. No APK was found under `mobile/android/app/build/outputs`; there is no local EAS build record available in the audited files/history. This does not prove that no cloud build ever succeeded.
- The configured profile APK would target `10.0.2.2:5100`, i.e. a backend reachable via the Android emulator host alias. It is not configured for production.
- Generated `mobile/android/app/src/main/AndroidManifest.xml` currently lists:
  - `INTERNET`
  - `READ_EXTERNAL_STORAGE` (max SDK 32)
  - `RECORD_AUDIO`
  - `SYSTEM_ALERT_WINDOW`
  - `VIBRATE`
  - `WRITE_EXTERNAL_STORAGE` (max SDK 32)
- This is the locally generated manifest, not a verified final merged/release manifest. The permissions should be reviewed before release; no permission changes were made.
- Build limitations observed: `java`, `adb`, `gradle`, and `eas` were unavailable on PATH; no APK exists locally. No EAS profile for production/preview is configured. No build was attempted.

## 7. Known pending issues and risks

### Confirmed from source or current environment

1. **Phase 3 has no verified runtime regressions.** The Home/Properties tests requested do not exist in the mobile package; the device-level checks remain pending.
2. **Property details and buyer actions are placeholders.** Property cards reach a later notice; save property/search are not implemented.
3. **Buyer dashboard and personal features are placeholders.** Buyer route is `RolePlaceholder`; notifications are not implemented.
4. **Agent CRM/listing flows are placeholders.** Agent dashboard is `RolePlaceholder`; agent registration is invite-only; listing destinations are later notices.
5. **Technician/Property Care workflows are placeholders.** Only auth entry points and role routes exist; care and technician landing screens are placeholders.
6. **No integration, E2E, accessibility, or performance suite is configured for mobile.**
7. **Backend/API port mismatch:** local backend `.env` says 5000 while mobile points to 5100. Port 5100 is healthy now, but process and DB identity are unverified.
8. **Database test isolation is unverified.** Health `200` is not proof of a restricted test database/user. Do not write data until the target is confirmed.
9. **Android toolchain is missing from PATH** and the APK/build result is not available locally.
10. **All mobile sources are Git-untracked.** There are no tracked diffs to recover or review; source provenance and whether this is intended must be confirmed before staging.

### Not established / assumptions to verify

- Whether any earlier Antigravity run passed the requested tests or produced an APK.
- Whether the currently healthy port 5100 service is the intended isolated test backend and which MongoDB account/database it uses.
- Whether all generated Android permissions are required in the eventual release manifest.
- Whether the current EAS project has cloud credentials/build records accessible to the developer.

## 8. VS Code handover instructions

### Workspace and toolchain

- Open the repository root: `C:\Projects\pakistanrealestatemarket`. Keep mobile commands scoped to `mobile/`; do not run Next.js commands to validate the Android app.
- The repository README documents Node.js 22 for the project. This machine currently reports Node **v24.22.0** and npm **11.19.1**; align Node with the documented Node 22 baseline before relying on reproducible builds.
- Install/use the Android Studio Android SDK and a supported JDK, and ensure `java` and `adb` are available. They were not available on PATH during this audit.
- Expo SDK and runtime versions are listed in §1. EAS CLI must satisfy the configured `>=27.10.0` requirement; no `eas` command was available on PATH during this audit.

### Required local services and safe startup

The mobile emulator profile targets local API port 5100. A Node process already owned that port and returned a ready response during the audit. **Do not start a second backend on that port without first identifying the existing listener and confirming its database target.**

If the approved isolated backend is stopped, start it from its own app directory only after confirming `backend/.env` points to the approved test database and the account is appropriately restricted:

```powershell
Set-Location C:\Projects\pakistanrealestatemarket\backend
$env:PORT = '5100'
npm run start:dev
```

The explicit port override is needed to match the mobile app; the checked `backend/.env` specifies 5000. Do not print or share the Mongo URI, JWT secret, or other credentials.

The mobile `.env` already exists locally and points to the emulator URL. Do not overwrite it. If dependencies must be restored, run from the app directory:

```powershell
Set-Location C:\Projects\pakistanrealestatemarket\mobile
npm ci
```

Start Metro with `npm run start`. After Android Studio/SDK/JDK and an emulator are configured, `npm run android` launches the native Android build/install path. These commands were **not** run during the audit. A physical phone cannot use `10.0.2.2`; do not repoint the app until a separately approved and reachable test URL is confirmed.

### Checks and build commands (not run except the typecheck)

From `mobile/`:

```powershell
npm run typecheck
npm run doctor
npx expo export --platform android
npm run android
```

`expo export` produces an Android JavaScript bundle/export; it is **not an APK build**. The configured EAS test APK command for a future, explicitly approved build is:

```powershell
npx eas-cli@latest build --profile mobile-test-apk --platform android
```

No mobile `npm test` command or mobile test suite exists. The backend has its own tests under `backend/test/`; `npm test` there runs all backend specs and must not be used as a substitute for mobile regression testing. Some backend integration/database tests can touch a database, so confirm their target and isolation before running any.

### Environment files and startup values

- Mobile: ignored `mobile/.env` exists; `mobile/.env.example` documents `EXPO_PUBLIC_API_BASE_URL`. `EXPO_PUBLIC_*` values are compiled into the app and are public, not a place for secrets.
- Backend: `backend/.env` exists and was not read for secret values. Backend startup requires correctly configured JWT and MongoDB settings; use the repository's existing local file and never paste its values into reports or commits.
- No environment file was modified by this audit. Verify that the MongoDB URI is an approved local/test target before any authenticated write workflow.

### Safe resumption

Treat `mobile/` as a separate application and avoid running root/website scripts. Preserve the current untracked files. Before implementation resumes, establish the exact 5100 listener/database target and make a reproducible Phase 3 emulator regression record against that isolated backend. Do not run migrations, admin provisioning, broad backend tests, or any production deployment as part of mobile bring-up.

## 9. Recommended next action

**Run a documented Phase 3 acceptance pass on an Android emulator against a confirmed isolated mobile-test backend.**

This is the single best next action because Phase 3 is the only current app area with substantial implemented parity code, while the requested footer, auth navigation, restart persistence, image behavior, filters, pagination, card routing, and signed-in buyer checks have no verified runtime result. Before running it, verify the identity of the process on port 5100, confirm its MongoDB database and user are restricted to test data, and install/configure the Android JDK/SDK/emulator. Do not begin implementation or write test data until those conditions are confirmed.

## Audit commands and exact outcomes

| Check | Outcome |
|---|---|
| `npm run typecheck` from repository root | **Failed as expected for the wrong directory:** root has no `typecheck` script. |
| `Set-Location mobile; npm run typecheck` | **PASS**, `tsc --noEmit`, exit code 0. |
| `GET /api/v1/health/live` on loopback port 5100 | **200**, `status: ok`. |
| `GET /api/v1/health/ready` on loopback port 5100 | **200**, `database: available`. |
| Listener check | 5100 listening (`node` process); 5000 not listening. |
| Android/EAS tool availability | `adb`, `java`, `gradle`, `eas` unavailable on PATH. |
| Local APK search | No APK found under `mobile/android/app/build/outputs`. |
| Mobile test suite | No mobile test script or suite found; none run. |
| Expo Doctor / export / native build / EAS build | Not run. |
| Database writes / migrations / provisioning | None performed by this audit. |
