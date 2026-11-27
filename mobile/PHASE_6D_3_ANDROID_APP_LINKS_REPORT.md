# Phase 6D-3 — Android HTTPS App Links

## Executive summary

Phase 6D-3 adds narrowly scoped Android HTTPS App Link configuration and a source-level inbound URL adapter for the source-approved native marketplace origin, `https://gharsafar.vercel.app`.

The Android filter claims only Phase 6D-1-safe public paths. Expo Router's `+native-intent` hook sends both cold-start and already-running URL deliveries through the existing Phase 6D-1 public normalizer and Phase 6D-2 protected-destination contract. Invalid, unsupported, browser-only, wrong-host, or unsafe URLs return no native redirection. Successful identical deliveries are deduplicated for two seconds.

The repository does not contain a production or Play App Signing SHA-256 certificate fingerprint, and the website's production `NEXT_PUBLIC_SITE_URL` value cannot be confirmed from source. No `assetlinks.json` was created and no real Android domain verification is claimed. Native declaration is complete; website association and signed-device verification remain deployment requirements.

## Files changed

Created:

- `mobile/src/features/app-links/inbound.ts`
- `mobile/src/app/+native-intent.tsx`
- `mobile/test/phase-6d3-app-links.test.cjs`
- `mobile/PHASE_6D_3_ANDROID_APP_LINKS_REPORT.md`

Modified:

- `mobile/app.json`
- `mobile/android/app/src/main/AndroidManifest.xml`

Inspected but unchanged:

- `mobile/app.config.ts`
- Phase 6D-1 URL normalization files
- Phase 6D-2 protected-destination and pending-restoration files
- website canonical-origin configuration
- authentication/session, SecureStore, route guards, tests, fixtures, and protected hash inventories

No dependency, environment file, website source, backend source, API contract, database, or business rule changed.

## Configured host and paths

Android package: `com.gharsafar.app`

Declared HTTPS host: `gharsafar.vercel.app`

The host is exact. No wildcard, preview hostname, admin hostname, HTTP scheme, custom port, or additional domain is configured.

One Android `VIEW` intent filter is configured with:

- `android:autoVerify="true"`;
- `BROWSABLE` and `DEFAULT` categories;
- HTTPS only;
- the exact host above;
- the following path declarations.

| Android path declaration | Phase 6D-1 use |
| --- | --- |
| prefix `/property/` | Canonical or legacy public property record URL, with strict ID normalization after delivery. |
| exact `/properties` | Public property search; query parameters are revalidated by Phase 6D-1. |
| exact `/agents` | Public agent directory. |
| prefix `/agents/` | Canonical public agent slug-ID URL, with strict ID normalization after delivery. |
| exact `/agencies` | Public agency directory. |
| exact `/projects` | Public project directory. |
| prefix `/projects/` | Strict public project slug URL. |

The filter intentionally does not claim:

- `/shared-location`;
- `/admin` or admin-host routes;
- `/care-ops`;
- `/buyer`, `/care`, `/technician`, or `/agent` protected roots;
- `/agencies/<slug>`, because native agency profile resolution requires an authoritative runtime exact-name catalog;
- website root `/`;
- unsupported or placeholder destinations.

Android path filters are only an initial OS boundary. Prefix matches are still passed through the strict URL normalizers, so malformed IDs, extra segments, unsupported queries, and unsafe values produce no route.

## Native configuration

`mobile/app.json` is the Expo app-config source and now includes the exact filter above. `mobile/app.config.ts` spreads the resolved base config without replacing `android`, so the filter survives all existing build-profile validation. A source-level config resolution check confirmed one `autoVerify` filter and package `com.gharsafar.app`.

The checked-in `mobile/android/app/src/main/AndroidManifest.xml` mirrors the same filter so the current native project does not depend on an unperformed prebuild to contain the declaration. The existing `gharsafar` custom-scheme filter is unchanged.

Expo requires `android.intentFilters` with `autoVerify: true` plus a two-way website/native association for Android App Links ([Expo Android App Links](https://docs.expo.dev/linking/android-app-links/)). This phase implements only the native side because the website fingerprint input is unavailable and website modification was prohibited.

## Inbound URL handling

`mobile/src/app/+native-intent.tsx` exports Expo Router's `redirectSystemPath`. Expo Router invokes this hook for both the initial URL and URL events received while the app is already running. The hook catches every error and returns `null` rather than crashing or fabricating a destination. Expo Router defines a falsy result as no redirection, leaving the current safe route unchanged ([Expo Router native-intent contract](https://docs.expo.dev/router/advanced/native-intent/)).

`mobile/src/features/app-links/inbound.ts` performs the following:

1. obtains an exact normalized fingerprint for short-window duplicate detection;
2. calls Phase 6D-2 `normalizeInboundWebsiteUrl`, which first applies all Phase 6D-1 HTTPS origin, credential, encoding, path, ID, slug, query, and browser-fallback checks;
3. converts only a validated native `Href` into an internal Expo Router path;
4. rejects missing dynamic parameters, external Href strings, traversal segments, fragments, backslashes, control characters, and non-scalar parameters;
5. for a validated protected URL delivered by another approved future source, calls Phase 6D-2 `preservePendingDestination` and returns only its existing login route;
6. returns `null` for browser-only, unsupported, rejected, already-authenticated protected, or otherwise unsafe results.

The Android filters in this phase claim public routes only. The protected branch exists to ensure the inbound adapter composes safely with Phase 6D-2 and does not bypass it if an approved protected delivery source is introduced later.

## Cold/warm duplicate prevention

Each handler instance records successful URL fingerprints for two seconds. A second delivery of the same URL during that window returns `null`, whether the duplicate is marked initial or warm. The handler uses a small time-pruned map, so interleaved `A → B → A` duplicates are also suppressed. Different URLs remain navigable, and the same URL can be opened again after the window.

Expo Router already memoizes its initial URL internally; this additional source-level guard covers overlap between an initial delivery and a subsequent native URL event without relying on undocumented navigation behavior.

## Security and fallback behavior

- Exact approved HTTPS origin validation remains centralized in Phase 6D-1.
- Android uses an exact host, not a wildcard.
- Public route parameters are normalized before an internal path is constructed.
- Unknown hosts, HTTP/unsafe schemes, malformed encodings, malformed IDs/slugs, extra segments, duplicate or array queries, unsupported filters, and external session markers produce no route.
- `/shared-location` remains browser-only and its fragment/token is never converted to a native destination.
- Admin, Care Ops, protected roots, and unsupported website paths are not claimed by the Android filter.
- Agency slug profiles remain browser-owned because no display name is guessed from a slug.
- The inbound adapter never restores auth, creates an account session marker, or constructs a protected record route itself. It delegates protected state exclusively to Phase 6D-2.
- Existing Expo Router guards and backend authorization remain unchanged.

## Signing fingerprint and `assetlinks.json` status

Repository inspection found:

- no `.jks` or `.keystore` release signing file;
- no `eas.json` containing a source-visible signing profile;
- no source-controlled SHA-256 signing certificate fingerprint;
- no `assetlinks.json` under the website public tree or elsewhere in the repository;
- an Expo/EAS project ID and Android package name, neither of which reveals the signing fingerprint.

The website's canonical origin is determined at deployment from `NEXT_PUBLIC_SITE_URL` and production validation requires it to be an HTTPS origin. Source does not expose the production value. Native Phase 6D-1 currently approves `https://gharsafar.vercel.app`, but source alone cannot prove that this equals the deployed canonical website origin.

Attempts to inspect the live website and `https://gharsafar.vercel.app/.well-known/assetlinks.json` through the available web inspection path were unsuccessful. Deployed association availability is therefore **unverified**, not claimed absent.

No fingerprint was invented, no debug fingerprint was substituted, and no misleading website association file was created.

## Required deployment work

Before Android can verify this domain, an authorized release owner must:

1. confirm that the production `NEXT_PUBLIC_SITE_URL` is exactly `https://gharsafar.vercel.app`; if it is not, update the native approved origin and intent-filter host in a separately reviewed change;
2. obtain the correct SHA-256 fingerprint for every production signing identity that must open links:
   - EAS-managed signing: inspect the production Android credential through the authorized EAS credentials workflow;
   - Google Play App Signing: use the Play App Signing certificate/Digital Asset Links snippet, not a local upload or debug key unless that key actually signs the distributed app;
3. separately approve and publish `frontend/public/.well-known/assetlinks.json` for package `com.gharsafar.app` with relation `delegate_permission/common.handle_all_urls` and the exact production fingerprint(s);
4. serve it directly over HTTPS from the exact configured host with `application/json`, without a redirect;
5. produce a newly signed Android build containing this manifest and install it on a device;
6. verify OS domain state and cold/warm behavior on that signed build.

Until those steps are complete, `autoVerify` is declared but successful Android domain verification must not be claimed.

## Regression test coverage

`mobile/test/phase-6d3-app-links.test.cjs` contains 11 source-level tests covering:

1. exact Expo app-config host, paths, categories, package, and `autoVerify`;
2. supported Android-filter path matching and explicit protected/browser exclusions;
3. checked-in manifest parity and absence of broad protected roots;
4. public property, search, agent, agency-list, and project routing through the real Phase 6D-1 normalizer;
5. unknown hosts, unsafe schemes, invalid claimed paths, and unsafe query rejection;
6. browser-only and unsupported destination handling;
7. cold/warm and interleaved duplicate suppression plus later re-opening;
8. Phase 6D-2 pending restoration integration and external marker rejection;
9. validated Href conversion and traversal/non-scalar rejection;
10. `+native-intent` cold/warm delegation and fail-closed error behavior;
11. confirmation that no signing fingerprint or association file was fabricated.

These are source-level tests. They do not establish Android OS domain verification or installed-build behavior.

## Validation results

### Focused Phase 6D-3 tests

```powershell
node --test test/phase-6d3-app-links.test.cjs
```

Result: **11 passed; 0 failed; 0 cancelled; 0 skipped; 0 todo** (`duration_ms 680.3545`).

### Resolved Expo configuration

```powershell
node -e "const { getConfig } = require('@expo/config'); const { exp } = getConfig(process.cwd(), { skipSDKVersionRequirement: true }); const filters = exp.android && exp.android.intentFilters; if (!Array.isArray(filters) || filters.length !== 1 || filters[0].autoVerify !== true) process.exit(1); console.log(JSON.stringify({package: exp.android.package, intentFilters: filters}, null, 2));"
```

Result: exit code 0. Resolved package: `com.gharsafar.app`; one exact-host `autoVerify` filter containing the seven configured path declarations.

### Full mobile test suite

```powershell
$phaseTests = @(rg --files test -g '*.test.cjs' | Sort-Object); node --test $phaseTests
```

Result: **369 passed; 0 failed; 0 cancelled; 0 skipped; 0 todo** (`duration_ms 7675.778`). This preserves all 358 tests that passed before Phase 6D-3 and adds 11 focused tests.

### TypeScript

```powershell
npm.cmd run typecheck
```

Result: exit code 0; `tsc --noEmit` completed with no diagnostics.

### Protected-file integrity

```powershell
node --test test/phase-1-discovery.test.cjs test/phase-2-contact-analytics.test.cjs test/phase-2-property-details.test.cjs test/phase-2-property-reporting.test.cjs test/phase-2-similar-properties.test.cjs test/phase-2-visitor-chat.test.cjs test/phase-3c-buyer.test.cjs test/phase-4-agent.test.cjs
```

Result: **130 passed; 0 failed; 0 cancelled; 0 skipped; 0 todo** (`duration_ms 2467.2299`). No protected source hash or fixture entry changed in Phase 6D-3.

The project has no lint script and no local ESLint executable. Running `npx expo lint` could install or configure dependencies, which this phase prohibits, so lint was unavailable and was not run.

## Limitations and out-of-scope confirmation

- No release fingerprint or website association was available, so Android verification is incomplete until the deployment work above is performed.
- No signed build, APK, emulator, physical-device, browser, `adb`, Play-installed, cold-start, warm-start, or OS verification test was performed.
- No `assetlinks.json`, website source, deployment, production environment, secret, signing credential, dependency, backend, API, or database was changed.
- Phase 6D-1 and Phase 6D-2 behavior was reused, not rewritten.
- No protected UI route, role guard, session store, SecureStore implementation, or protected-file inventory was changed.
- No build, prebuild, migration, seeder, reset, database operation, deployment, Git staging, or commit was performed.
- Phase 6D-4 and later phases were not started.

The repository continues to report `?? mobile/` because the entire mobile directory is pre-existing untracked content. Ordinary Git diff cannot distinguish these Phase 6D-3 files from earlier mobile work.
