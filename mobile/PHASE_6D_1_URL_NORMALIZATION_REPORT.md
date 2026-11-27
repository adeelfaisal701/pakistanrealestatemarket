# Phase 6D-1 — Canonical URL Contract & Normalization

## Executive summary

Phase 6D-1 adds a pure, typed website-URL normalizer and focused regression tests. It converts only approved public Ghar Safar website URLs into existing Expo Router route descriptors. It does not execute navigation, restore authentication, persist a destination, or change any screen, API, website, backend, configuration, or business rule.

The implementation fails closed for malformed or ambiguous supported paths. Known website destinations that must remain on the website return an explicit browser result rather than being reinterpreted as native routes. Agency profiles map natively only when an authoritative public-agency name catalog produces exactly one slug match; otherwise they explicitly fall back to the browser.

## Files created and changed

Created for this phase:

- `mobile/src/features/marketplace/url-normalization.ts`
- `mobile/test/phase-6d1-url-normalization.test.cjs`
- `mobile/PHASE_6D_1_URL_NORMALIZATION_REPORT.md`

Modified pre-existing files: none.

No files were deleted or renamed. No protected-file fixture or hash inventory was changed.

## Architecture and route mapping

`normalizeWebsiteUrl` is a pure function in `mobile/src/features/marketplace/url-normalization.ts:239`. It accepts an absolute URL string plus an optional authoritative agency-name catalog and returns one of three typed results:

- `native`: an existing Expo Router `Href` plus the recognized source kind;
- `browser`: the original approved website URL plus an explicit fallback reason;
- `rejected`: a typed validation/rejection reason, with no route.

External parsing is separated from navigation execution. The module reuses the existing canonical public origin from `mobile/src/features/property-details/contact-actions.ts` and existing marketplace route builders from `mobile/src/features/marketplace/routes.ts`. It performs no React work, network request, storage write, authentication work, or navigation call.

| Website contract | Normalized existing native destination | Rules |
| --- | --- | --- |
| `/property/<slug>-<24-hex-id>` | `/property/[id]` | Strict slug/suffix split; route contains only the normalized lowercase ID. |
| `/property/<24-hex-id>` | `/property/[id]` | Preserved legacy website behavior; uppercase or lowercase accepted. |
| `/agents` | `/agents` | No query or fragment accepted. |
| `/agents/<slug>-<24-hex-id>` | `/agents/[id]` | Canonical slug-ID form only; bare agent IDs are not a website contract. |
| `/agencies` | `/agencies` | No query or fragment accepted. |
| `/agencies/<slug>` | `/agencies/profile?name=<exact-name>` | Only after exactly one authoritative exact agency name slugifies to the URL slug. |
| `/projects` | `/projects` | Existing list route. |
| `/projects/<slug>` | `/projects/<slug>` | Lowercase ASCII slug grammar, maximum 160 characters. |
| `/properties?<supported-query>` | `/properties` with typed string params | Only current website/native filters are preserved and validated. |

The record parser at `url-normalization.ts:134` does not search arbitrary text for an ID. It requires either the complete legacy ObjectId segment (property only) or a valid slug followed by one final hyphen and exactly 24 hexadecimal characters. Uppercase IDs are normalized to lowercase. A slug containing another ObjectId-looking token is rejected as ambiguous.

The property-search parser at `url-normalization.ts:147-219` accepts only:

- `purpose`: `Sale` or `Rent`;
- `city`, `keyword`, or `area`: trimmed, non-control text up to 100 characters;
- `propertyType`: the six current native/website values;
- `minPrice`, `maxPrice`, `minArea`, `maxArea`: finite non-negative decimal strings;
- `areaUnit`: `Marla`, `Kanal`, `SqFt`, or `SqYd`;
- `bedrooms`: current native choices `1` through `5`;
- `feature`: one of the current native feature values;
- `sortBy`: `newest`, `price_asc`, `price_desc`, or `featured`;
- `page`: a positive integer;
- `limit=20`: accepted only as the website's fixed page-size marker, then omitted because the native route owns its fixed page size.

Duplicate keys, array-shaped keys, unsupported aliases such as `sort`, simultaneous `keyword` and `area`, unknown parameters, invalid enums, invalid numbers, empty values, and out-of-contract paging are rejected. No new filters or aliases were introduced.

## Supported and rejected URL patterns

Supported native normalization:

- canonical property slug-ID URLs and legacy bare property ObjectIds;
- canonical agent slug-ID URLs;
- agent, agency, and project list URLs;
- unique authoritatively resolved agency slugs;
- strict project detail slugs;
- the public property list with no query or a validated supported query.

Rejected without a native route:

- relative or malformed URLs;
- non-HTTPS schemes, including `http:` and `javascript:`;
- origins other than the exact approved Ghar Safar origin;
- URLs containing username/password credentials;
- malformed percent encoding, encoded path separators, empty/doubled path segments, or extra supported-route segments;
- malformed, short, extra, or ambiguous IDs and slugs;
- query strings on detail/list routes that do not accept them;
- fragments on native-supported routes;
- duplicate, array-shaped, unknown, empty, or invalid search parameters;
- external `buyerSession`, `careSession`, or `agentSession` query parameters on any approved-site URL.

Browser fallback, with the approved original URL preserved:

- `/shared-location`, including its browser-owned fragment/token flow;
- Admin, Care Ops, private-location recipient, and all other unsupported approved-site destinations;
- legacy agency name query URLs;
- agency slugs without an authoritative catalog, with no match, or with multiple names that collapse to the same slug.

An invalid supported route is rejected; it is never converted into a different record or a generic native destination.

## Agency-resolution decision and evidence

The website's current agency resolver derives agencies from all public agents, normalizes exact `agencyName` values, and compares the website slug function (`frontend/src/lib/seo/public-data.ts:37-52`). The backend's public-agent endpoint is public and returns the complete active/verified public-agent set (`backend/src/modules/users/users.controller.ts:40-44` and `backend/src/modules/users/users.service.ts:107-125`). Mobile already exposes that contract as `fetchPublicAgents` (`mobile/src/features/marketplace/api.ts:141-143`).

The separate public-agencies/featured-agencies aggregation is not a reliable arbitrary-slug resolver because its result is capped to eight records (`backend/src/modules/users/users.service.ts:143-208`). It is therefore not used as resolution evidence.

To keep this sub-phase pure and avoid UI or network rewiring, `publicAgencyNames` derives a case-insensitively deduplicated exact-name catalog from the existing public-agent response shape (`url-normalization.ts:101-109`). The caller may pass that catalog to the normalizer. `agencyProfile` (`url-normalization.ts:221-233`) runs the website-equivalent slug algorithm and permits native mapping only for exactly one match. It never reconstructs a display name from a slug. Missing, unknown, or colliding resolution returns an explicit browser fallback.

## Security and fallback behavior

- Exact HTTPS origin allowlisting happens before route mapping (`url-normalization.ts:246-250`).
- Credentials and malformed encodings are rejected.
- Decoded path segments cannot contain `/`, `\\`, `?`, or `#`, preventing encoded separators from changing route structure (`url-normalization.ts:120-132`).
- Supported native routes enforce exact segment counts, query rules, slug grammar, and identifier grammar.
- Search values are allowlisted and independently validated; caller-provided session generation markers are never copied into route params.
- Browser-only destinations are represented explicitly and never masquerade as native success.
- `/shared-location` remains entirely browser-owned; the normalizer does not inspect, persist, log, or expose private-location data.
- The module performs no authentication, session restoration, authorization inference, storage, or navigation side effect.

## Regression test coverage

`mobile/test/phase-6d1-url-normalization.test.cjs` transpiles and loads the actual production normalizer and its real route-builder/origin dependencies. Its 13 cases cover:

1. canonical property slug-ID and legacy bare-ID mapping;
2. malformed, short, extra, and ambiguous property identifiers;
3. valid percent encoding, encoded separators, and malformed escapes;
4. canonical agent URLs, uppercase IDs, and rejected bare/ambiguous agent IDs;
5. project list/detail mapping and malformed project slugs/segments;
6. all supported native property-search fields plus the website fixed limit;
7. duplicate, array-shaped, alias-conflicting, and unsupported queries;
8. invalid search enums, numbers, text, paging, and page-size overrides;
9. unique agency resolution, missing catalog, missing match, slug collision, and legacy name-query fallback;
10. exact-name derivation from the existing public-agent shape;
11. unknown hosts, unsafe schemes, credentials, and relative inputs;
12. `/shared-location` and unsupported approved-site browser fallback;
13. all three external session-marker injection attempts.

No test mocks or substitutes the normalization decision itself.

## Validation results

### Focused Phase 6D-1 tests

Command:

```powershell
node --test test/phase-6d1-url-normalization.test.cjs
```

Result: **13 tests passed; 0 failed; 0 cancelled; 0 skipped; 0 todo**. Node reported `duration_ms 543.7495`.

### Full mobile test suite

Command:

```powershell
$phaseTests = @(rg --files test -g '*.test.cjs' | Sort-Object); node --test $phaseTests
```

Result: **344 tests passed; 0 failed; 0 cancelled; 0 skipped; 0 todo**. Node reported `duration_ms 6507.7225`. This includes the 13 new tests and all 331 pre-existing mobile tests.

### TypeScript

The initial `npm run typecheck` shell entry was blocked before npm started because this machine's PowerShell policy disallows `npm.ps1`. The Windows command shim was then used:

```powershell
npm.cmd run typecheck
```

Result: exit code 0; `tsc --noEmit` completed with no diagnostics.

### Protected-file integrity

Command:

```powershell
node --test test/phase-1-discovery.test.cjs test/phase-2-contact-analytics.test.cjs test/phase-2-property-details.test.cjs test/phase-2-property-reporting.test.cjs test/phase-2-similar-properties.test.cjs test/phase-2-visitor-chat.test.cjs test/phase-3c-buyer.test.cjs test/phase-4-agent.test.cjs
```

Result: **130 tests passed; 0 failed; 0 cancelled; 0 skipped; 0 todo**. Node reported `duration_ms 1753.6656`. The carrier includes the existing byte-for-byte protected-file and approved-entry hash assertions. No protected hash or exception was updated.

No build, APK generation, deployment, database operation, migration, seed, reset, or device test was run.

## Git working-tree status

The repository reports `?? mobile/`. The entire mobile project is pre-existing untracked content from the repository's Git perspective, so ordinary Git status/diff cannot distinguish these three Phase 6D-1 files from earlier mobile work. No file was staged or committed.

Direct inspection and the protected integrity tests confirm that this phase created only the three files listed above and did not modify a pre-existing application source, test, fixture, configuration, website, or backend file.

## Limitations and explicitly out-of-scope work

- This layer is not wired to an Android intent, Expo linking listener, or UI navigation entry point; it only defines and tests canonical normalization results.
- No authentication return flow, session restoration, pending-destination persistence, or session marker creation was implemented.
- No Android HTTPS App Link, intent filter, Expo configuration, or `assetlinks.json` work was performed.
- Agency native mapping requires a caller-supplied authoritative catalog. Without one, it deliberately returns a browser fallback. No new lookup endpoint or API call was added.
- Runtime cold-start/already-running deep-link delivery was not tested because it belongs to later approved work and requires integration/device validation.
- No Home, buyer, Care, technician, agent, Phase 6B, or Phase 6C behavior was changed.
- No website, backend, API contract, database schema, business rule, dependency, environment, or configuration was changed.
- Phase 6D-2 and all other phases were not started.

Phase 6D-1 stops at the pure normalization contract and awaits explicit review and approval.
