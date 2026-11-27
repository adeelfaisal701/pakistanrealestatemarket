# Phase 6C Blocking Corrections Report

Date: 2026-11-19

Scope: the three blocking findings in `PHASE_6C_FINAL_CODE_REVIEW.md` only

## Executive summary

The three Phase 6C sign-off blockers are corrected:

1. A delayed Property Care picker result is now bound to the exact mounted screen/session/request/photo-kind context that started it. Blur, unmount, request replacement, session replacement, or sign-out prevents the result from starting an upload or writing stale local state.
2. An agency PATCH with an ambiguous outcome can no longer be blindly replayed. The client attempts a GET-only reconciliation, accepts it only when returned fields actually prove the requested state, and otherwise preserves the selected files in an explicit blocked state with review and discard actions.
3. The Property Care tests now exercise the actual `CareWorkspace`, `RequestEditor`, and `PhotoUpload` component lifecycles in addition to the existing draft-store tests.

H3 pagination, M1 category handling, and the already-correct confirmed-PATCH/profile-refresh recovery were preserved. No Phase 6B source, backend, website, database, API contract, business rule, dependency, environment file, or protected hash fixture was changed.

Before editing the Expo-dependent picker flow, the installed Expo 58 package versions were checked against the official [Expo ImagePicker v58 documentation](https://docs.expo.dev/versions/v58.0.0/sdk/imagepicker/) and [Expo Router URL-parameter documentation](https://docs.expo.dev/router/reference/url-parameters/). No package or configuration change was needed.

## Blocker 1: late private photo picker uploads

### Original finding and root cause

`PhotoUpload.choose` awaited the native picker and then used its original async closure to call `onUpload`. A blur or unmount did not cancel that JavaScript continuation. `useCareAction.run` checked the session and duplicate lock, but did not refuse a new mutation after its component had unmounted. This allowed an inactive same-account detail screen to start a private upload after the picker returned.

There was also a subtler rerender race: an old picker continuation can retain the `active=true` callback from the render that opened it. Merely passing a new callback on blur is insufficient unless the async continuation reads the latest callback.

### Correction

- `src/components/property-care/PhotoUpload.tsx:6-26`
  - Requires a `contextKey` containing role, account ID, Care session version, request ID, and photo kind.
  - Tracks a mounted/context generation and invalidates the prior generation synchronously when `contextKey` changes.
  - Reads `canUpload` through a ref updated on every render, so a blur/background rerender cannot be bypassed by an older closure.
  - Rechecks the generation, mounted state, and current active/session predicate after the picker resolves, before mapping private URIs, before upload, and before local error/loading writes.
  - Keeps selected file descriptors only in the immediate picker/upload continuation; nothing is added to the request-draft store or persistent storage.
- `src/components/property-care/RequestDetail.tsx:15-34`
  - Supplies the exact context key for customer problem photos and technician before/after photos.
  - Supplies a live predicate requiring both an active screen and `currentCare(session)`.
- `src/features/property-care/hooks.ts:17-29`
  - `useCareAction.run` now refuses to start transport when its component is unmounted, in addition to the existing pending/current-session guards.

These checks are additive to the existing authenticated private-photo routes, session AbortController, post-response current-session checks, no-store binary reads, and in-memory private-image cleanup.

## Blocker 2: ambiguous agency PATCH outcomes

### Original finding and root cause

The previous helper treated every rejected PATCH as a normal failure. A timeout or lost response after the backend committed uploaded media therefore left the original files selected and the Save button available. A second tap could send the same logical files again. The existing profile GET was not evidence of which media the agency PATCH accepted.

### Correction

- `src/features/agent/agency-save.ts:4-73`
  - Separates confirmed PATCH results from GET-reconciled results.
  - Treats known HTTP validation/auth/resource/size/conflict/rate-limit rejections as definite server rejections and preserves the existing corrected-retry behavior.
  - Treats network, timeout, response-loss, and other unproven outcomes as ambiguous.
  - On ambiguity, performs one read through the existing `GET /agencies/manage/profile` adapter; it never automatically repeats PATCH.
  - `agencyUpdateMatches` compares only fields actually returned by the existing contract. It supports exact normalized scalar and retained-gallery reconciliation, and deliberately refuses to claim a match when any local upload file is present because the GET response has no upload identifier or byte-level proof.
  - Throws `AgencySaveUncertainError` when GET fails or cannot prove the desired result, retaining the refreshed agency value when available for review.
- `src/components/agent/Tools.tsx:30-50`
  - Preserves draft fields, retained-gallery selection, and selected files when an outcome is uncertain.
  - Locks editing, new file selection, and Save while that attempt is unresolved.
  - Writes a successfully reconciled/observed agency GET to the exact current private query scope for review without treating unverifiable local files as confirmed.
  - Offers a GET-only “Refresh agency profile for review” action.
  - Offers an explicitly confirmed “Discard blocked local attempt” action that clears local files without sending PATCH. Its warning states that the server may already have applied the update.
  - Suppresses the ordinary retryable mutation presentation while the explicit uncertain state is active.
  - Preserves the previous confirmed-PATCH/profile-GET-failure behavior: accepted files are retired, the confirmed agency is cached, and “Retry account refresh” invokes only the profile GET.

This establishes at-most-one automatic PATCH attempt. It does not claim exactly-once upload semantics.

## Blocker 3: actual Property Care lifecycle coverage

### Original finding and root cause

The earlier “blur/remount” test obtained the same draft store twice. It did not mount the production components, run the focus callback, remove/remount `RequestEditor`, exercise its `useSyncExternalStore` subscription, or defer the real picker integration. It therefore could not detect the late-picker bug or component wiring regressions.

### Correction

`test/phase-5-care.test.cjs:184-275` now includes component-level harnesses that transpile and execute the production components and hooks:

- A valid picker result uploads while the exact context remains active.
- A picker opened on an active render is resolved after an actual inactive-prop rerender; no upload starts.
- A picker resolves after component cleanup; no upload and no stale state write occurs.
- A picker started for request/account/session A resolves after context B replaces it; it cannot upload, while a new B picker can.
- An unmounted production `useCareAction` refuses mutation transport at its start boundary.
- `CareWorkspace` runs its production focus lifecycle, mounts `RequestEditor`, removes it on blur, and remounts it with the same current-session draft and selected category.
- The production `RequestEditor` submit path captures the exact immutable attempted body. A subsequent edit cannot alter that body, and an ambiguous result remounts into the uncertain-outcome UI.
- A production `RequestEditor` submit is held pending while the authenticated Care session changes. Its late completion neither opens a route nor changes the replacement account’s blank, ready draft.

The existing store, duplicate-create, authenticated private-photo, memory cleanup, account isolation, role-specific upload, and uncertain-create tests remain present and pass.

## Exact files changed

Application source:

- `mobile/src/components/property-care/PhotoUpload.tsx`
- `mobile/src/components/property-care/RequestDetail.tsx`
- `mobile/src/features/property-care/hooks.ts`
- `mobile/src/features/agent/agency-save.ts`
- `mobile/src/components/agent/Tools.tsx`

Tests:

- `mobile/test/phase-4-agent.test.cjs`
- `mobile/test/phase-5-care.test.cjs`

Deliverable:

- `mobile/PHASE_6C_BLOCKING_CORRECTIONS_REPORT.md`

`mobile/test/fixtures/phase-4-protected.json` was inspected but not changed. Its final SHA-256 remains `59C68F0CEFA7F36BA143BCDCFF24832C647F4AD2A8F138EF9E4AC87ADC9F2B2D`; none of the approved correction files is an entry requiring a protected hash update.

## Agency regression coverage

`test/phase-4-agent.test.cjs:251-340` covers:

- Confirmed PATCH plus successful profile GET: one PATCH, one profile GET, accepted files cleared.
- Confirmed PATCH plus failed profile GET: one PATCH; explicit retry invokes only profile GET.
- Definite HTTP 400 rejection: selected files retained, profile GET and reconciliation GET skipped, corrected retry remains possible.
- Ambiguous response loss with selected media: one PATCH, GET reconciliation, explicit blocked state, files retained, Save disabled, manual refresh GET only, explicit discard sends no PATCH.
- Reconciliation that proves exact scalar/retained-gallery fields: the operation is confirmed through GET and profile refresh continues.
- A local upload file: reconciliation always refuses to infer byte identity from public media URLs.
- Failed reconciliation GET: explicit uncertain error and exactly one PATCH.

No ambiguous test path issues an automatic or user-button PATCH replay while the attempt remains blocked.

## Validation

All commands were run from `mobile/` unless a repository root is stated.

### Final focused Phase 4/5 suite

```powershell
node --test test/phase-4-agent.test.cjs test/phase-5-care.test.cjs
```

Result: 82 tests, 82 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo; duration 1257.442 ms.

Breakdown from individual final-file runs: Phase 4 Agent 40/40; Phase 5 Care 42/42.

### Final complete mobile suite

```powershell
$phase6cTestFiles = Get-ChildItem -LiteralPath 'test' -Filter '*.test.cjs' -File | Sort-Object Name | ForEach-Object FullName
node --test $phase6cTestFiles
```

Result: 331 tests, 331 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo; duration 8004.2764 ms.

All existing Phase 1-6B suites were included. No test was filtered, skipped, removed, or weakened.

### TypeScript

```powershell
npm.cmd run typecheck
```

Result: exit code 0. `tsc --noEmit` emitted no diagnostics.

### Protected-file integrity carrier suites

```powershell
node --test test/phase-1-discovery.test.cjs test/phase-2-contact-analytics.test.cjs test/phase-2-property-details.test.cjs test/phase-2-property-reporting.test.cjs test/phase-2-similar-properties.test.cjs test/phase-2-visitor-chat.test.cjs test/phase-3c-buyer.test.cjs test/phase-4-agent.test.cjs
```

Result: 130 tests, 130 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo; duration 1921.5595 ms. This includes every existing byte-for-byte/hash inventory assertion found in the test tree and the Phase 4 fixture check.

### Whitespace, staging, and scope checks

```powershell
git diff --check
git diff --cached --check
git status --short
```

Both diff checks exited 0 with no output. Status remains only `?? mobile/`, consistent with the pre-existing wholly untracked mobile tree; nothing is staged. Because ordinary Git diff cannot represent pre-existing untracked files, a direct read-only scan of all seven changed source/test files plus `phase-4-protected.json` also found no trailing whitespace, missing final newline, or conflict marker.

### Development-run disclosure

The first combined focused run after adding the new `currentCare` source import reported 76 passes and 6 failures because the pre-existing `RequestDetail` harness did not mock that newly consumed module and attempted to load Expo runtime code under Node. The harness was given the same current-session predicate it already modeled; no assertion was deleted or weakened. The affected Phase 5 suite then passed 42/42. Subsequent source hardening changed the blur test to rerender with a new inactive callback, and all final validations above were rerun.

## Remaining limitations

- The backend supplies neither an idempotency key for agency media PATCH nor stable identifiers that relate selected local bytes to returned media URLs. Therefore a response-lost upload containing local files cannot be automatically proven successful or safely retried. The native client now chooses the safe behavior: retain and block the attempt, allow GET-only inspection, and require explicit discard before any later independent update.
- A deliberate discard followed by manually selecting and uploading the same files can still duplicate media if the original PATCH committed. The UI warning makes that risk explicit; eliminating it requires a backend idempotency/deduplication contract, which was outside the approved scope.
- The existing in-memory Property Care uncertain-create marker still cannot survive process termination. Cross-restart exactly-once creation likewise requires a backend idempotency contract. This was an already documented non-blocking limitation and was not changed.
- The independent review’s non-blocking C6C-05 and C6C-06 observations were not expanded into unrelated implementation work because this task authorized blocking corrections only.
- Phase 6B remains unreviewed context. No Phase 6B file was modified or silently approved.

## Restrictions confirmation

No backend, website, database, API contract, business rule, dependency, manifest, environment file, production configuration, or protected fixture was modified. No APK/build, deployment, database operation, device test, dependency installation, staging, commit, or Phase 6D/6E/6F work was performed.

PASS WITH LIMITATIONS — Safe behavior established, with documented non-blocking limitations.
