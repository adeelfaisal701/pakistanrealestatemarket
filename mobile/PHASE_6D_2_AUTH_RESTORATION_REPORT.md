# Phase 6D-2 — Authentication & Protected Destination Restoration

## Executive summary

Phase 6D-2 implements a memory-only, allowlisted pending-destination contract for supported buyer, Property Care customer, technician, and agent website URLs. A destination opened while signed out or while session verification is in progress is bound to that exact authentication flow, revalidated after authentication, supplied with current process-local session markers, and dispatched through the existing Expo Router protected routes.

The current Phase 6B session generation is sufficient for this workflow and was reused without modification. Authentication, SecureStore, login forms, role guards, workspaces, backend authorization, and API contracts were not rewritten or weakened.

## Files changed

Created:

- `mobile/src/features/auth/protected-destination.ts`
- `mobile/src/features/auth/pending-destination.ts`
- `mobile/src/components/auth/PendingDestinationRestorer.tsx`
- `mobile/test/phase-6d2-auth-restoration.test.cjs`
- `mobile/PHASE_6D_2_AUTH_RESTORATION_REPORT.md`

Modified:

- `mobile/src/app/index.tsx` — replaces only the normal signed-in role-home redirect with `PendingDestinationRestorer`, which falls back to the same existing role home when no valid destination remains.
- `mobile/test/fixtures/phase-4-protected.json` — updates only the `src/app/index.tsx` SHA-256 from `E72F6EF501CB6B5931D0D32513BE7F326E191C2B7D9EE09247870117C8992BED` to `0AEFF2485D6484A70622042A689CF2B4B6AFFB352C2CEDAD5198A449CAC3A2B8`.

No other protected source, assertion, hash, fixture entry, configuration, dependency, website file, or backend file changed.

## Architecture inspected and retained

The implementation was based on the current source rather than earlier reports:

- Phase 6D-1 public URL normalization remains unchanged and is reused as the origin, scheme, credential, encoding, external-session-marker, and public/browser fallback boundary.
- `session-store.ts` already increments `sessionGeneration` whenever restore, sign-in, or sign-out begins and suppresses obsolete asynchronous completions.
- Buyer, Property Care, technician, and agent feature-session modules already create account-scoped process-local versions and abort their old account scopes.
- `secure-storage.ts` serializes credential writes and commits tokens last. It remains credentials-only.
- `_layout.tsx` continues to own unchanged backend-verified role and agent-completion guards.
- Existing workspace route parsing continues to validate current `buyerSession`, `careSession`, and `agentSession` markers before opening private record views.

Official Expo SDK 58 Router documentation was checked before the integration. The implementation uses the existing protected-route model and `router.replace`; it does not add App Links, intent filters, or new Router configuration.

## Pending destination preservation and restoration

`normalizeInboundWebsiteUrl` first calls the Phase 6D-1 `normalizeWebsiteUrl`. Public native routes, explicit browser fallbacks, rejected origins/schemes/encodings, `/shared-location`, and external session-marker rejection retain their existing results. Only an approved-origin `unsupported-destination` result is considered for the protected allowlist.

`preservePendingDestination` then:

1. accepts only a discriminated, validated `ProtectedDestination` produced by the allowlist parser;
2. stores it in process memory only, never in SecureStore, route query text, logs, or a general string route;
3. applies a 15-minute lifetime;
4. binds it either to the restore currently in progress or exactly the next sign-in generation;
5. returns the correct existing login entry (`/login` or `/care-login`) for the caller;
6. replaces any older pending intent, while a new rejected/public/browser intent clears the older protected intent.

If an initial restore finds no stored token, the binding moves once to the next interactive login. A restore retry updates the restore binding to the retry generation. An unrelated restore, later account switch, extra sign-in generation, explicit logout, expiration, or invalid descriptor clears the destination.

After a verified session reaches the existing entry route, `PendingDestinationRestorer` leases the destination exactly once, resolves it using the current account-scoped feature session, dispatches `router.replace`, and clears it. The lease blocks repeated auth callbacks and rerenders from causing duplicate navigation. A rejected navigation dispatch invalidates the one-shot destination and falls back safely.

When there is no pending destination—or after one is rejected—the entry route uses the same `homeRouteFor` result as before.

## Supported protected URL mapping

| Website URL | Required role | Existing native result |
| --- | --- | --- |
| `/buyer` | buyer | `/buyer` |
| `/buyer/profile` | buyer | `/buyer?view=profile` |
| `/buyer/saved-properties` | buyer | `/buyer?view=saved-properties` |
| `/buyer/saved-searches` | buyer | `/buyer?view=saved-searches` |
| `/buyer/inquiries` | buyer | `/buyer?view=inquiries` |
| `/buyer/inquiries?conversation=<ObjectId>` | buyer | `/buyer?view=conversation&id=...&buyerSession=<current>` |
| `/buyer/notifications` | buyer | `/buyer?view=notifications` |
| `/buyer/requirements` | buyer | `/buyer?view=requirements` |
| `/buyer/requirements?create=1` | buyer | `/buyer?view=create-requirement&buyerSession=<current>` |
| `/buyer/requirements/<ObjectId>` | buyer | `/buyer?view=requirement&id=...&buyerSession=<current>` |
| `/care` and supported Care list/tool paths | buyer | `/care?view=...&careSession=<current>` |
| `/care/new[?category=<supported>]` | buyer | `/care?view=new&category=...&careSession=<current>` |
| `/care/requests/<ObjectId>` | buyer | `/care?view=detail&id=...&careSession=<current>` |
| `/technician` and supported technician list paths | technician | `/technician?view=...&careSession=<current>` |
| `/technician/jobs/<ObjectId>` | technician | `/technician?view=detail&id=...&careSession=<current>` |
| `/agent` and supported business-tool paths | complete agent | `/agent?view=...&agentSession=<current>` |
| `/agent/listings/<ObjectId>/edit` | complete agent | `/agent?view=edit&id=...&agentSession=<current>` |

Supported simple agent mappings are listings, add-property/create, advertisements, leads, agency profile, and requirements. `/agent/calls` remains a browser fallback because the audited source has no approved one-to-one native destination. Admin, Care Ops, buyer maintenance legacy aliases, private-location recipient URLs, and unrecognized protected paths are not invented as native destinations.

## Role and session validation

- Buyer and Property Care customer destinations require a verified buyer and a current matching buyer/Care account session.
- Technician destinations require a verified technician and the current matching technician Care session. Existing technician profile/activity checks and backend assignment checks remain authoritative.
- Agent destinations require a verified agent, a completed profile, and the current matching agent session.
- Wrong-role and incomplete-agent results are discarded before navigation; normal role-home/profile-completion guards continue unchanged.
- The auth `sessionGeneration` must exactly match the bound restore or next sign-in generation.
- The active feature session account ID must equal the verified session user ID.
- ObjectIds, categories, descriptor fields, views, and allowed keys are validated both when parsing the external URL and again immediately before route creation.
- Record IDs are normalized to lowercase; slugs or arbitrary text are never used as private record identifiers.

## Security protections

- Only the exact approved HTTPS website origin accepted by Phase 6D-1 can enter protected normalization.
- Arbitrary internal route strings are never stored or replayed.
- Duplicate, array-shaped, unsupported, empty, or malformed query parameters are rejected.
- External `buyerSession`, `careSession`, and `agentSession` values are rejected and never copied. Markers are generated solely from the active account-scoped native session.
- Pending state is memory-only and time-limited. No authentication token, profile, private address, coordinate, image URI, or private-location recipient token is stored with it.
- `/shared-location` remains an explicit browser-only result.
- Explicit logout clears pending state through the existing central `onSignOut` invalidation mechanism.
- Account switching and stale asynchronous auth completions cannot use an earlier generation's destination.
- One atomic lease prevents duplicate navigation from repeated login callbacks or rerenders.
- Expo Router role guards and backend role/ownership/assignment checks remain in force.

## Regression test coverage

`mobile/test/phase-6d2-auth-restoration.test.cjs` loads the actual production normalization, pending-state, and route-resolution functions. Its 14 cases cover:

1. signed-out buyer preservation and one-time restoration with a current buyer marker;
2. authorized complete-agent edit restoration and current agent marker creation;
3. incomplete-agent rejection;
4. technician detail restoration and wrong-role buyer rejection;
5. Property Care category validation and current Care marker creation;
6. destination restoration during a verified stored-session restore;
7. restore-without-token rebinding to exactly the next interactive login;
8. invalid identifier and expired destination discard;
9. external session-marker, duplicate, and array-shaped query rejection;
10. account-switch and late-generation isolation;
11. logout clearing;
12. preservation of Phase 6D-1 public and browser-only behavior;
13. second-pass account-session and runtime descriptor validation;
14. entry-route integration while login and SecureStore remain unchanged.

The existing Phase 6B tests continue to cover obsolete login/profile responses, same-account new generations, serialized credential persistence, logout during pending work, and stale 401 behavior.

## Validation results

### Focused Phase 6D-2 tests

```powershell
node --test test/phase-6d2-auth-restoration.test.cjs
```

Result: **14 passed; 0 failed; 0 cancelled; 0 skipped; 0 todo** (`duration_ms 485.1659`).

### Full mobile test suite

```powershell
$phaseTests = @(rg --files test -g '*.test.cjs' | Sort-Object); node --test $phaseTests
```

Result: **358 passed; 0 failed; 0 cancelled; 0 skipped; 0 todo** (`duration_ms 6389.3324`). This consists of all 344 tests that passed before Phase 6D-2 plus the 14 new focused tests.

### TypeScript

```powershell
npm.cmd run typecheck
```

Result: exit code 0; `tsc --noEmit` completed with no diagnostics.

### Protected-file integrity

```powershell
node --test test/phase-1-discovery.test.cjs test/phase-2-contact-analytics.test.cjs test/phase-2-property-details.test.cjs test/phase-2-property-reporting.test.cjs test/phase-2-similar-properties.test.cjs test/phase-2-visitor-chat.test.cjs test/phase-3c-buyer.test.cjs test/phase-4-agent.test.cjs
```

Result: **130 passed; 0 failed; 0 cancelled; 0 skipped; 0 todo** (`duration_ms 1471.8909`). The only changed protected hash is the exact `src/app/index.tsx` integration described above.

The project has no lint script and no local ESLint executable. Running `npx expo lint` could install or configure dependencies, which this phase explicitly prohibits, so lint was unavailable and was not run.

## Known limitations

- Phase 6D-2 supplies the production preservation/restoration API and authenticated entry integration. No Android App Link or intent delivery exists yet, so an OS-delivered website URL cannot call `preservePendingDestination` until separately approved inbound-link integration is implemented.
- Pending state intentionally does not survive process termination. This avoids durable cross-account private intent state and keeps SecureStore credentials-only. A killed app requires the user to open the URL again.
- The 15-minute lifetime is checked when authentication attempts restoration; no background timer is needed because unconsumed memory disappears with the process.
- Unsupported website destinations continue to use Phase 6D-1 browser/public fallback. No new screen or route alias was invented.
- Device-level cold-start, warm-start, Android domain association, and installed-app behavior remain unverified because builds, App Links, and device tests were out of scope.

## Working tree and out-of-scope confirmation

The repository continues to report `?? mobile/` because the complete mobile directory is pre-existing untracked content. Ordinary Git diff cannot provide granular evidence inside it. No changes were staged or committed.

No HTTPS App Link, intent filter, `assetlinks.json`, website, backend, API contract, database, business rule, Phase 6B implementation, Phase 6C implementation, unrelated UI feature, dependency, environment, or build configuration was changed. No migration, seeding, reset, database operation, APK build, device test, deployment, staging, or commit was performed.

Phase 6D-3 and later phases were not started.
