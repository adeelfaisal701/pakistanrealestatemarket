# Phase 6B - Session Integrity (H1 and H2 only)

## Pre-edit inspection and implementation plan

Recorded before source edits on 2026-11-19. The complete Phase 6A audit was read, along with the current auth store/client/storage/API/completion screen, auth call sites, role-specific session wrappers, and related restoration/storage/login/integrity tests. Current source is authoritative. Initial Git status was `?? mobile/`; the whole existing mobile directory is untracked. A new 737-file non-runtime SHA-256 baseline was captured for this phase, separate from the audit baseline. Environment files and runtime/generated directories are excluded and preserved.

1. **Lifecycle:** `restore`, `signIn`, and `signOut` increment the existing private sessionVersion. Restore reads SecureStore token/area, verifies `/users/profile`, persists user and commits signed-in state. Login persists metadata then token and commits signed-in state. Logout immediately suppresses token reads, clears local user/caches and attempts every persisted-key deletion. Buyer, agent and Care wrappers invalidate their own account scopes when auth identity changes.
2. **Profile writes:** restore is partially generation-guarded; refreshProfile is not. Agent completion starts GET/PATCH requests and calls setUser after awaiting them. setUser awaits saveUser and then mutates the active user without checking origin, generation or concurrent hydration ordering.
3. **Token attachment:** the sole shared Axios request interceptor awaits SecureStore getToken and attaches Authorization. There is no immutable session association or recheck after that await. Installed Axios source was inspected: interceptor execution precedes adapter dispatch; asynchronous token attachment must be checked on both sides of its await. Caller-bound profile requests also need an expected generation before scheduling the interceptor.
4. **401 behavior:** the response interceptor forwards only the URL for an authenticated non-auth 401. The store immediately logs out on `/users/profile`, or starts one profile verification for other endpoints. A single boolean prevents recursive/concurrent verification, but neither request nor verification result is bound to its original session.
5. **Invalidation:** version checks already prevent some late restoration/login state commits. They do not prevent stale profile writes, pending native writes, or an obsolete login's cleanup from clearing a newer session. SecureStore operations currently overlap; checking only after persistence cannot undo an already completed native write safely.
6. **Root causes:** H1 lacks a session-bound profile mutation capability and hydration ordering; persistence can complete out of order. H2 loses the authorizing generation and processes late errors against current state. Component unmount guards alone cannot fix either foundation defect.
7. **Smallest safe plan:** retain one auth store and its existing sessionVersion. Add generation/account/revision-bound profile update handles; make latest-started hydration authoritative. Serialize existing SecureStore mutations with current-operation guards, retaining token-last commit and synchronous logout suppression. Bind Axios authorization/401 metadata to the same generation, cancel if generation changes while reading a token, and scope verification locks/results per generation. Bind completion GET/PATCH and restoration/refresh to their originating generation. Add deterministic deferred-promise tests; update only exact affected expected hashes, including dependent test-file hashes, without changing assertions.

The direct H1/H2 dependencies `secure-storage.ts` and auth `api.ts` are included because state-only checks cannot protect persisted credentials or bind a profile call before Axios schedules its interceptor. No other feature workflow, endpoint, guard, cache policy, or navigation mapping is included. The installed Expo SDK is ~58; existing SecureStore API usage was checked against the [SDK 58 SecureStore documentation](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/). No package/config/native-project change is planned.

## Implementation

The store remains the single source of active identity. Its existing generation now invalidates restoration, login and profile work. A profile update context also orders concurrent hydration: the latest request wins. Both checks run before persistence and after persistence; an obsolete response cannot commit. The setter rejects missing context, another account, admin and unknown roles.

Starting a valid replacement login retires the old role scope immediately. SecureStore remains authoritative for persisted credentials: no token is cached in a second store. Its writes are serialized, token-last commit is retained, obsolete work is skipped, and cleanup finishes before newer credentials. A stale login no longer performs unconditional cleanup. Native reads are suppressed after logout. This also covers the same-account re-login case.

Axios stores request generation in a WeakMap when it attaches the token. It checks generation before and after the asynchronous read. A stale request is cancelled before dispatch. Profile calls provide an expected generation, so they cannot attach a newer token if scheduling is delayed. Metadata is not a header or a persisted value.

Only a current 401 can reach the handler. Current profile 401 still expires the session; other endpoint 401s still verify the profile. The verification lock is per-generation. Old completion/finalization cannot unlock or terminate a newer session. Errors propagate; no request is retried.

## Files

- `mobile/src/features/auth/session-store.ts`: generation and profile contexts.
- `mobile/src/lib/api-client.ts`: request association.
- `mobile/src/lib/secure-storage.ts`: guarded persistence.
- `mobile/src/features/auth/api.ts`: request binding.
- `mobile/src/app/agent/profile-completion.tsx`: guarded completion.
- Three Phase 2 test files: hash literals only.
- `mobile/test/fixtures/phase-4-protected.json`: eight values.
- New regression test and this report.

Inspected the complete audit, AGENTS, those files, role helpers, the root wiring, login and registration paths and relevant tests.

Additional inspected paths:

```text
AGENTS.md
mobile/AGENTS.md
mobile/PHASE_6_INTEGRATION_AUDIT.md
mobile/package.json
mobile/tsconfig.json
mobile/src/app/_layout.tsx
mobile/src/features/auth/types.ts
mobile/src/features/auth/roles.ts
mobile/src/features/buyer/session.ts
mobile/src/features/agent/session.ts
mobile/src/features/property-care/session.ts
mobile/src/components/auth/RealEstateLoginForm.tsx
mobile/test/baseline-stabilization.test.cjs
mobile/test/phase-1-corrections.test.cjs
mobile/test/phase-3b-buyer.test.cjs
mobile/test/phase-4-agent.test.cjs
mobile/test/phase-5-care.test.cjs
mobile/node_modules/axios/lib/core/Axios.js
```

## Validation

- Focused: 33/33.
- Full: 303/303, including the original 270.
- TypeScript: passed.
- Integrity: 194 checks passed (144 fixture entries and 50 inline hashes). The existing agent entry exception was preserved.

## Protected fixture

| File | Old | New |
| --- | --- | --- |
| `mobile/src/features/auth/session-store.ts` | `3D79679C5A3A8B2A5BA556F045887877C2A02BD41B64E86DD241FF445913F72A` | `1642496DE2E985D3D51160074F2E14185863A4817AB0851BB9A4793A0E1649EC` |
| `mobile/src/lib/api-client.ts` | `B53D903B101D9BC94DD18E7AF9DEBDA13CAAFF19BB85F1ED486F5C656F947886` | `0F9E58C4FB808B69E1B73DE5B71ADA16F35880546D28B7C69ABF480D83EBDE55` |
| `mobile/src/lib/secure-storage.ts` | `C6987FC25554B0D869DEDDE9DA719440262DA554DE5C5E5C22CEF46659FCC6E7` | `95CA7FF2CF0A2609DBAC2F076AFF45F18275DB92DD1B5C3099AF2D862C18FF56` |
| `mobile/src/features/auth/api.ts` | `5542C655795D1DC03370357A4F36191CF599BDC3E92EE94D8D4F3BEF374AF58B` | `3647E50D55F6B558303548267B43C6F19517DAF7948226C8D058E8C6740E5C3F` |
| `mobile/src/app/agent/profile-completion.tsx` | `775860401E4891012F9011839468965A99A358C975618431F88670BE1795E6E5` | `F4B3BE27933FA14059F36E766863845DB8FCD5BA072B92422BFCFCC866CB03A8` |
| `mobile/test/phase-2-similar-properties.test.cjs` | `B227F29DE08CDDD551BE64BBF6E7C47DFA068BB8D6B5A3EFFD872D808C818918` | `9C69EA33E42FDA61A961669E627A126E081E815F73FD77A5341A9A323E12470E` |
| `mobile/test/phase-2-property-reporting.test.cjs` | `D9B07A3F31D155C8790B123217219916E85CDA7422C1350094D48B04580383E1` | `F7934769D7854C868E37B5B599D60608F3BE86185F65BA5FE785A543C3E44584` |
| `mobile/test/phase-2-visitor-chat.test.cjs` | `1C1DB0B64F692D533D16CC62B41777093120A2CA75D0FF44EB3606AF31B8DE32` | `8A8D41960F30384DC00AFE7A9A580692ACE39CB8884A2B9378203C923075D9CC` |

Each source hash covers its approved change. Each test hash covers only the two source hashes inside that test. The fixture has eight updated values and 136 untouched values. No assertion changed.

## Commands and results

Run from `mobile/`:

```powershell
node --test test/phase-6b-session-integrity.test.cjs
$phase6bTests = @(rg --files test -g '*.test.cjs')
node --test @phase6bTests
npm.cmd run typecheck
```

The focused suite passed 33 tests. The complete suite passed 303 tests. Both had zero failures, skips, cancellations and todo items. TypeScript exited zero. The original 270 tests remain.

An independent check verified 194 integrity references. It first flagged the known agent entry, then passed using the existing approved exception.

`npm.cmd run lint` could not run because the manifest has no lint script. No installation was attempted.

Git diff checks passed. The untracked edits were also checked. All files outside the scope were preserved.

## Limits

The 33 regressions cover all three roles; logout; restoration; overlapping profile hydration; native persistence failures; same-account renewal; stale and current 401s; concurrent verification; unauthenticated traffic; error propagation; and completion GET/PATCH.

The final snapshot contains 739 files: nine changed files and two new files. The other 728 were unchanged. Git still shows the pre-existing untracked mobile directory. Nothing was staged or committed.

No device test occurred. These tests do not prove Android runtime behavior. SecureStore can still fail; no refresh protocol was added.

No backend, website, database, environment or API-contract changes occurred. No dependencies, build, deployment or production actions ran. The other findings remain open.

Phase 6C has not started.
