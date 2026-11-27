# Phase 6C — Independent Final Code Review

Date: 2026-11-19

Scope: H3, H4, M1, and M6 only

## Final verdict

**FAIL — One or more issues require correction before sign-off.**

The implemented H3 response parsing, the core H4 memory-only request-draft store, M1 category preselection, and the confirmed-PATCH/failed-profile-refresh portion of M6 are directionally correct. However, Phase 6C is not ready for final sign-off because:

1. a private-photo picker result can start an upload after its detail screen has blurred or unmounted; and
2. an agency PATCH that is accepted by the server but loses its response is still presented as a retryable failure, allowing the same selected files to be uploaded again.

The high-risk H4 lifecycle regression is also not exercised through the actual component focus/background/remount path. The green test totals therefore do not close the review findings.

Phase 6B remains externally unverified and is not approved by this review.

## Executive findings

| ID | Area | Severity | Status | Blocks sign-off | Summary |
| --- | --- | --- | --- | --- | --- |
| C6C-01 | H4 private-photo lifecycle | Medium | Confirmed | Yes | A deferred picker result can invoke the upload callback after `RequestDetail`/`PhotoUpload` unmounts. |
| C6C-02 | M6 ambiguous PATCH outcome | Medium | Confirmed | Yes | A response-lost-after-commit PATCH retains accepted files and permits a blind duplicate multipart replay. |
| C6C-03 | H4 test quality | Medium | Confirmed | Yes | The test named for blur/remount only re-reads the store; it never drives focus/AppState or mounts/remounts `RequestEditor`. |
| C6C-04 | H3 metadata hardening | Low | Confirmed | No | Metadata fields are range-checked but not checked for internal consistency or against the requested page/limit. |
| C6C-05 | H4 confirmed-navigation race | Low | Confirmed | No | The recovery button and original success callback can push the same detail route twice. |
| C6C-06 | M6 session/cache test gap | Low | Confirmed | No | M6 UI tests stub the action/session guards and do not assert the exact private cache key or an agency-specific account switch. |

## H3 — Agency pagination review

### Result

The original H3 defect is corrected. The implementation reads the actual sibling `data` and `meta` properties and no longer sends the response through the generic `unwrap` helper that discards metadata.

### Contract and data flow evidence

- `backend/src/modules/properties/properties.controller.ts:54-58`, `PropertiesController.findAll` — the public endpoint delegates to `findAll`.
- `backend/src/modules/properties/properties.service.ts:658-679`, `PropertiesService.findAll` — returns `{ data, meta: { total, page, limit, totalPages } }`.
- `backend/src/common/interceptors/transform.interceptor.ts:28-38`, `TransformInterceptor.intercept` — emits `data` and `meta` as siblings in the HTTP envelope.
- `mobile/src/features/agent/api.ts:60-62`, `agentApi.agencyListings` — reads the complete Axios response envelope and passes `response.data` to the endpoint-local parser.
- `mobile/src/features/agent/api.ts:17-26`, `parseAgencyListingPage` — requires an array and integer, nonnegative/positive metadata fields.

This matches the real wire shape:

```text
{
  success,
  statusCode,
  data: Listing[],
  meta: { total, page, limit, totalPages }
}
```

### UI lifecycle and boundaries

- `mobile/src/components/agent/Tools.tsx:34` keys the query by private agent session, agency name, and page.
- `mobile/src/components/agent/Tools.tsx:35` resets local page state when the agency name changes.
- `mobile/src/components/agent/Tools.tsx:45` renders an explicit empty state and bounds Previous/Next using page one and `totalPages`.
- `mobile/src/features/agent/hooks.ts:15-16` disables automatic retries and preserves the query error for `Result`/manual Retry.
- `mobile/src/components/agent/AgentWorkspace.tsx:28-36` scopes pull-to-refresh to the current private agent key.
- `mobile/src/features/agent/session.ts:15-27` account-scopes keys and rejects a response after session replacement, even if transport ignores cancellation.

No off-by-one error, repeated-page loop, stale agency-key reuse, or swallowed normal-backend error was found.

### Finding C6C-04 — Metadata consistency is not fully validated

- **Severity:** Low
- **Status:** Confirmed
- **Relevant function:** `parseAgencyListingPage`
- **Evidence:** `mobile/src/features/agent/api.ts:17-26`; `mobile/test/phase-4-agent.test.cjs:150-161`
- **Technical explanation:** The parser validates field types and simple bounds, but discards `meta.page` and `meta.limit`. It accepts internally contradictory metadata such as `total: 7`, `limit: 6`, `totalPages: 0`, or a returned page different from the requested page.
- **Failure scenario:** A malformed response for requested page one returns page two data with `totalPages: 0`. Native accepts it, labels it as local “Page 1,” and disables Next, hiding valid pagination.
- **Current-backend reproducibility:** Not reproduced with the current backend; `PropertiesService.findAll` computes `totalPages` and echoes the validated request page/limit.
- **Blocks sign-off:** No. This is defensive hardening rather than a normal-contract failure.
- **Minimal correction:** Pass expected page/limit into the parser (or validate immediately after parsing), require exact equality, and require `totalPages === Math.ceil(total / limit)`. Do not require `page <= totalPages`, because the existing API can legitimately return an empty out-of-range page.
- **Regression test:** Add mismatched page, mismatched limit, and inconsistent total/totalPages cases to the malformed-metadata test.

## H4 — Property Care draft and duplicate-submission review

### Draft-store lifecycle

The memory-only store is correctly keyed by the stable `CareSession` object:

- `mobile/src/features/property-care/request-draft.ts:50-64` creates an external store with immutable snapshots and subscriptions.
- `mobile/src/features/property-care/request-draft.ts:67-84` stores it in a module-level `WeakMap<CareSession, RequestDraftStore>` and deletes it explicitly on session cleanup.
- `mobile/src/features/property-care/session.ts:6-11` keeps the same session object while account ID and role are unchanged, then clears the old draft and aborts the old request scope before replacement.
- `mobile/src/components/property-care/CareWorkspace.tsx:18-20` remounts the workspace for a new session version.
- `mobile/src/components/property-care/CareWorkspace.tsx:24,37` removes the active child on blur/background while leaving the module/session store alive.
- `mobile/src/components/property-care/RequestEditor.tsx:10-21` subscribes with `useSyncExternalStore`, so a new editor instance reads the same current-session store.

This survives view changes, pushed `/care` route instances, blur, backgrounding, and component remount while the same authenticated Care session remains alive. Sign-out, account switch, role change, restore transition, session expiry, and same-account re-login all pass through a non-current identity/status in the current session store, causing `session.ts:9-11` to clear and replace the draft.

### Duplicate-create and late-response behavior

- `mobile/src/features/property-care/request-draft.ts:57-63` permits field mutations only while outcome is `ready`.
- `mobile/src/features/property-care/request-draft.ts:96-112` captures one body, validates it, publishes `submitting`, refuses another submit, and moves to `confirmed`, `ready`, or `uncertain`.
- Only HTTP 400/422 returns to `ready` (`request-draft.ts:87-89`). This is conservative: authentication, rate-limit, server, timeout, and transport failures cannot be assumed not to have persisted.
- `backend/src/modules/maintenance/maintenance.service.ts:149-160` performs customer/phone validation before persistence.
- `backend/src/modules/maintenance/maintenance.service.ts:166-210` persists before notification promises finish, proving that a later server error can follow a committed request.
- `mobile/src/features/property-care/session.ts:17-22` rejects a late old-session completion after abort/current-session recheck.

The in-process uncertain marker prevents a second create after timeout or unknown failure. Process termination still loses the marker; complete cross-restart deduplication is impossible without a backend idempotency contract. The explicit discard/start-over action is advisory and can still create a duplicate after the warning; that limitation is accurately communicated by `RequestEditor.tsx:14`.

### Private-photo data flow

The new draft store itself contains no photo data:

- `mobile/src/features/property-care/request-draft.ts:7-12` contains only form, instructions, outcome, and confirmed ID.
- `mobile/src/components/property-care/RequestEditor.tsx:15` creates the request before offering detail-screen photos.
- `mobile/src/features/property-care/api.ts:20-25` keeps selected `CareFile` descriptors in the immediate multipart call.
- `mobile/src/components/property-care/PrivateMaintenanceImage.tsx:10-16` uses an account/request/image-scoped memory key, `gcTime: 0`, current-session checks, and explicit inactive/unmount removal.
- `mobile/src/features/property-care/private-image.ts:7-17` uses authenticated, no-store binary transport and returns only a memory data URI.
- No Property Care draft/photo path writes to AsyncStorage or SecureStore.

Account replacement prevents an old picker result from uploading under the new account because `currentCare(session)` fails. The inactive same-account screen case is not protected, as described next.

### Finding C6C-01 — Picker completion can upload after unmount

- **Severity:** Medium
- **Status:** Confirmed
- **Relevant functions/components:** `PhotoUpload.choose`, `useCareAction.run`, `RequestDetail`
- **Evidence:** `mobile/src/components/property-care/PhotoUpload.tsx:6-9`; `mobile/src/components/property-care/RequestDetail.tsx:30-33`; `mobile/src/features/property-care/hooks.ts:17-28`; `mobile/src/components/property-care/CareWorkspace.tsx:24,37`
- **Technical explanation:** `choose` awaits `ImagePicker.launchImageLibraryAsync` and then unconditionally calls `onUpload(files)`. Blur/background makes `active` false and removes `RequestDetail`, but the stale async closure remains. `useCareAction.run` checks `pending` and current account/session, not its `mounted` ref, before starting transport. The mounted ref only suppresses UI writes after the request.
- **Failure scenario:** A buyer opens a request, taps “Select & upload private photos,” then backgrounds the app or navigates to another `/care` view while the picker is open. The detail child unmounts. The buyer selects an image; the old closure starts `POST /maintenance/requests/:id/images` from the inactive screen. Its progress/result is invisible, and the private URI remains captured through the upload.
- **Cross-account effect:** A real account switch is rejected by `currentCare`; this finding is an inactive-screen mutation, not a cross-account disclosure.
- **Blocks sign-off:** Yes. The requested H4/private-photo lifecycle is not safe across the audited blur/background/unmount boundary.
- **Minimal correction:** Add `!mounted.current` to the start guard in `useCareAction.run`, and guard `PhotoUpload` after the picker await so it neither calls `onUpload` nor writes local state after unmount. No photo persistence or backend change is needed.
- **Regression test:** Defer the picker promise, blur/unmount the detail screen, resolve it with a valid private URI, and assert that no upload transport and no unmounted state write occurs. Add an account-switch variant as defense in depth.

### Finding C6C-03 — The blur/remount regression is store-only

- **Severity:** Medium
- **Status:** Confirmed
- **Relevant test:** `mobile/test/phase-5-care.test.cjs:105-117`
- **Technical explanation:** The test calls `getCareRequestDraft` twice with the same object and labels that a blur/remount. It never mounts `RequestEditor`, subscribes through `useSyncExternalStore`, fires `useFocusEffect`, changes AppState, or unmounts/remounts the workspace/editor. It therefore cannot detect C6C-01 or a wiring failure between the store and component lifecycle.
- **Failure scenario:** The helper store test remains green even if the actual screen does not resubscribe after focus, or if an async private picker starts work after unmount.
- **Blocks sign-off:** Yes, as a validation-completeness issue for the highest-risk approved finding.
- **Minimal correction:** Add a component-level harness that enters data, drives focus/background false, verifies editor removal, returns/remounts, and verifies the same draft/outcome. Separately cover the deferred picker case.

### Finding C6C-05 — Confirmed recovery can push detail twice

- **Severity:** Low
- **Status:** Confirmed
- **Relevant functions/components:** `submitRequestDraft`, `useCareAction.run`, `RequestEditor`
- **Evidence:** `mobile/src/features/property-care/request-draft.ts:107-109`; `mobile/src/features/property-care/hooks.ts:24-26`; `mobile/src/components/property-care/RequestEditor.tsx:12-14,21`
- **Technical explanation:** The store publishes `confirmed` before `useCareAction.run` finishes its awaited cache cancellation and invokes the original success callback. During that gap the enabled “Open confirmed request” button can clear/push detail; the original callback then clears/pushes the same detail again.
- **Failure scenario:** Slow query cancellation allows the confirmed recovery card to render. A quick tap produces two identical detail entries in the navigation stack. It does not create a second backend request.
- **Blocks sign-off:** No.
- **Minimal correction:** Disable or show loading on the confirmed recovery button while `action.busy` is true. A genuinely late/remounted confirmation has a fresh non-busy action and remains recoverable.
- **Regression test:** Hold `cancelQueries`, press the recovery button, then release cancellation and assert only one navigation push.

## M1 — Care category preselection review

### Result

No blocking M1 defect was reproduced.

- `backend/src/modules/maintenance/maintenance.constants.ts:7-18` defines the seven authoritative keys.
- `mobile/src/features/property-care/validation.ts:2` mirrors those exact keys.
- `mobile/src/components/property-care/CareWorkspace.tsx:41`, `Services` — obtains `item.key` from the categories response, seeds the current-session store, and passes that exact key to `open`.
- `mobile/src/components/property-care/CareWorkspace.tsx:29-30` binds the parameter to `careSession` and serializes it into the Router push.
- The installed Expo Router declaration, `mobile/node_modules/expo-router/build/typed-routes/types.d.ts:88`, defines output values as `string | string[] | undefined`; `careCategoryFromRoute` correctly accepts only a single string.
- `mobile/src/features/property-care/request-draft.ts:27-32` rejects arrays, invalid keys, and stale session markers.
- `mobile/src/features/property-care/request-draft.ts:35-47` preserves the existing missing/invalid default (`plumbing`).
- `mobile/src/features/property-care/request-draft.ts:69-74` uses route preselection only for a new store. Existing same-session edits win on navigation return.
- `mobile/src/features/property-care/session.ts:9-11` and the WeakMap key prevent a category/draft crossing account or role boundaries.

The helper and service-card tests at `mobile/test/phase-5-care.test.cjs:128-148` exercise valid, missing, invalid, array, stale-session, default, and exact-card-key cases. The broader component-lifecycle gap is recorded as C6C-03.

## M6 — Agency upload reliability review

### Confirmed-PATCH/refresh-failure result

The audited M6 sequence is corrected:

- `mobile/src/features/agent/agency-save.ts:10-18` makes the PATCH the first awaited operation and catches only the later profile-refresh failure into a separate result.
- `mobile/src/components/agent/Tools.tsx:42-43` writes the confirmed agency response to `[...agentKey(session), 'agency']`, clears accepted draft/files, shows a refresh warning, and offers a profile-only retry.
- `mobile/src/components/agent/Tools.tsx:36-37` applies profile identity only when the returned ID and current AgentSession still match.
- `mobile/src/features/agent/hooks.ts:24-50` and `mobile/src/features/agent/session.ts:16-34` recheck current session after asynchronous work and before the success callback/cache write.
- `mobile/src/features/agent/hooks.ts:31-41` invalidates agency, agency-listing, and profile data within the current private session scope.

A confirmed PATCH followed by a failed profile GET no longer appears as an upload failure, selected files are retired, and “Retry account refresh” issues only the GET. A definite PATCH rejection skips the profile GET and retains input.

### Finding C6C-02 — Response-lost PATCH can be blindly replayed

- **Severity:** Medium
- **Status:** Confirmed
- **Relevant functions/components:** `saveAgencyWithProfileRefresh`, `AgentAgency`
- **Evidence:** `mobile/src/features/agent/agency-save.ts:10-18`; `mobile/src/components/agent/Tools.tsx:32,42`; `backend/src/modules/agencies/agencies.controller.ts:76-105`; `backend/src/modules/agencies/agencies.service.ts:130-158,234-249`
- **Technical explanation:** `saveAgencyWithProfileRefresh` does not distinguish a definite pre-persistence PATCH rejection from a timeout/network loss after server commit. Any rejected PATCH bypasses the success callback, so the file selection remains retryable. The backend preserves the current gallery when `galleryUrls` is omitted and appends every newly uploaded URL.
- **Failure scenario:** The server saves files and `profile.save()` succeeds, but the response is lost. Axios rejects, native displays upload failure, and the original files remain selected. Retrying sends them again; the backend appends new URLs for the same logical images.
- **Blocks sign-off:** Yes. The approved duplicate-upload safety is incomplete for an accepted-but-unconfirmed PATCH outcome.
- **Minimal correction:** Treat only known pre-commit validation/auth responses as definite retryable failures. Put timeout/network/5xx outcomes into an explicit uncertain-save state, block blind replay, refresh the managed agency profile, and ask the agent to inspect/discard or explicitly retry. Full automatic deduplication would require a backend idempotency contract and remains outside Phase 6C.
- **Regression test:** Simulate a PATCH that is recorded as accepted but rejects client-side, assert the same multipart files cannot be sent a second time without explicit uncertain-outcome resolution, and assert reconciliation uses GET only.

### Finding C6C-06 — M6 UI tests bypass real session/action guards

- **Severity:** Low
- **Status:** Confirmed
- **Relevant tests:** `mobile/test/phase-4-agent.test.cjs:166-199,250-299`
- **Technical explanation:** The M6 harness stubs `useAgentAction` and current-session behavior. It asserts one cache write, but not the exact account/version key. It has no agency-specific switch while the profile GET is pending.
- **Failure scenario:** An accidental wrong cache key or missing guard in the M6 component could remain green while generic session primitive tests still pass.
- **Blocks sign-off:** No by itself; source composition is correct for a confirmed response.
- **Minimal correction:** Use the real action/session wrapper in one integration-style test, switch agents during the profile refresh, and assert no old-session cache/identity/file-state write. Assert the exact cache key.

## Test-quality assessment

### Strong coverage

- H3's API mock now represents the real Axios envelope and sibling metadata (`phase-4-agent.test.cjs:144-162`).
- H3 UI coverage drives initial, next, final, empty, retry, agency rename, and pull-refresh branches (`:202-247`).
- H4 helper tests exercise store identity, session isolation, mutation immutability, duplicate submission, confirmed clearing, 422 retry, and uncertain replay blocking (`phase-5-care.test.cjs:105-180`).
- Existing Phase 5 tests continue to exercise authenticated private-image transport, memory cache removal, old-account rejection, upload validation, and role-specific routes (`:80-95`).
- M6 tests execute success/success, success/refresh-failure with GET-only retry, and PATCH failure (`phase-4-agent.test.cjs:250-299`).

### Gaps

1. The H4 “blur/remount” test is a store-unit test, not a component lifecycle test (C6C-03).
2. No test covers a deferred picker resolving after unmount (C6C-01).
3. No test covers an accepted-but-response-lost agency PATCH (C6C-02).
4. No composed test submits Care request A, replaces the session with B, and then resolves A's create. The generic request/session tests support the source-level conclusion, but the exact composition is inferred.
5. No test covers the confirmed recovery double-navigation window (C6C-05).
6. M6's UI harness bypasses the real action/current-session wrapper (C6C-06).

No existing assertion was found to have been removed or weakened. The new tests do execute their intended helper/UI branches, but their scope is narrower than some test names and report claims imply.

## Phase 6B dependency concerns

Phase 6B is unverified context, not approved here.

- Authenticated dispatch and response handling depend on `mobile/src/lib/api-client.ts:40-50,73-90` and the Phase 6B session generation.
- Agent and Care feature layers add independent AbortController and post-await current-session checks (`agent/session.ts:16-27`; `property-care/session.ts:17-22`). These protect late data even when transport ignores abort.
- Feature-session replacement currently relies on `session-store.ts` exposing a non-signed-in transition before new same-account credentials become active (`session-store.ts:81-102,118-145,170-175`). Under current source, same-account re-login replaces both Agent/Care sessions. If that Phase 6B behavior changes, the feature sessions should key directly on `sessionGeneration` rather than account ID/role alone.
- M6's `applyProfile` writes the in-memory Zustand user directly after current-session/ID checks (`Tools.tsx:36`) rather than using Phase 6B's revisioned profile-update API. No concrete cross-account overwrite was reproduced because the enclosing agent request checks the session before invoking it, but this interaction remains dependent on unapproved Phase 6B behavior.

Nothing in this review constitutes Phase 6B sign-off.

## Validation commands and actual results

All commands were run from `mobile/` unless stated otherwise.

### Focused Phase 4/5 suite

```powershell
node --test test/phase-4-agent.test.cjs test/phase-5-care.test.cjs
```

```text
tests 72
suites 0
pass 72
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 3931.365
```

### Complete mobile suite

```powershell
$phase6cTestFiles = Get-ChildItem -LiteralPath 'test' -Filter '*.test.cjs' -File | Sort-Object Name | ForEach-Object FullName
node --test $phase6cTestFiles
```

```text
tests 321
suites 0
pass 321
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 16568.5804
```

### TypeScript

```powershell
npm.cmd run typecheck
```

Result: exit code 0. `tsc --noEmit` emitted no diagnostics.

The package has no lint script. No dependency was installed and no build, Expo start, emulator, device, network API, database, or deployment operation was run.

## Read-only and modification verification

Before creating this review report, an aggregate SHA-256 inventory was computed for all 223 files returned by:

```powershell
rg --files mobile -g '!node_modules/**'
```

excluding `mobile/PHASE_6C_FINAL_CODE_REVIEW.md`. The pre-report aggregate was:

```text
3C2F3F425705E5DCF946BE5A71429B7613B695F38675DE7D1D26BEFEEA6C2506
```

Post-report verification returned the same 223-file aggregate:

```text
3C2F3F425705E5DCF946BE5A71429B7613B695F38675DE7D1D26BEFEEA6C2506
```

The matching pre/post count and aggregate confirm that no pre-existing mobile file changed while this review was prepared.

The first attempted inventory used recursive `Get-ChildItem` and encountered stale/generated `node_modules` paths plus an unavailable .NET `SHA256.HashData` API. It produced no usable fingerprint and performed no write. The successful inventory above excludes dependencies and uses `SHA256.Create().ComputeHash`.

The requested report is the only file created. No application source, test, fixture, implementation report, configuration, backend, website, environment, or database file was edited, formatted, renamed, or deleted. No file was staged or committed. No Phase 6D work was started.

Review stops here pending correction and explicit approval.
