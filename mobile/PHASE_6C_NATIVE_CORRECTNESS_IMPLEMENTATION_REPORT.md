# Phase 6C — Native Correctness Implementation Report

Date: 2026-11-19

Scope: H3, H4, M1, and M6 only

## Outcome

The four approved Phase 6C findings were implemented without changing backend, website, database, API contracts, business rules, dependencies, environment configuration, or protected Phase 6B source.

- H3 now reads the backend's real sibling `data` and `meta` properties, validates pagination metadata, renders an explicit empty state, bounds page controls, resets page state after an agency change, and preserves existing refresh/error behavior.
- H4 now keeps the customer request draft in account/session-scoped memory across blur, backgrounding, view changes, and remounts. It blocks concurrent creation, distinguishes definite validation rejection from uncertain outcomes, and requires explicit review/discard before another create after uncertainty.
- M1 now passes the selected category through Expo Router search parameters, validates it against the supported category list and current care session, and initializes the request draft safely.
- M6 now treats a successful agency PATCH as confirmed even if the subsequent account-profile refresh fails. Confirmed files are retired, the saved agency response seeds the private cache, and the retry control repeats only the profile GET.

The current Phase 6B session/API code remains externally unverified context. It was neither modified nor approved by this implementation.

## Files changed

### Application source

1. `mobile/src/features/agent/api.ts`
   - Added endpoint-local parsing for the actual `GET /properties` envelope.
   - Validates `data`, `total`, `page`, `limit`, and `totalPages` before returning the native page shape.
   - Leaves the protected shared `api-client.ts` unchanged.

2. `mobile/src/features/agent/agency-save.ts` — new
   - Encapsulates the two-result agency save lifecycle.
   - A failed profile refresh returns `{ saved, refreshError }` after a confirmed PATCH instead of converting the upload into a failure.

3. `mobile/src/components/agent/Tools.tsx`
   - Uses the confirmed PATCH response to seed the session-scoped agency cache.
   - Clears accepted drafts/files immediately after PATCH confirmation.
   - Shows a specific refresh warning and provides a profile-only retry.
   - Adds explicit agency-list empty state and safe page bounds.
   - Resets the listing page when the agency name changes.

4. `mobile/src/features/property-care/request-draft.ts` — new
   - Adds a `WeakMap<CareSession, RequestDraftStore>` memory-only draft lifecycle.
   - Stores request fields, instructions, category/options, outcome, and confirmed request ID only.
   - Stores no photo bytes, file objects, previews, or URIs.
   - Handles `ready`, `submitting`, `uncertain`, and `confirmed` outcomes.
   - Blocks field/category changes while an attempt is submitting or uncertain so the retained draft always matches the attempted body.
   - Treats only HTTP 400/422 as definite retryable rejection; other failures remain uncertain.

5. `mobile/src/features/property-care/session.ts`
   - Clears the previous session's request draft before aborting/replacing that care session.
   - Preserves existing request cancellation and mutation locking.

6. `mobile/src/components/property-care/CareWorkspace.tsx`
   - Extends internal navigation with an optional category parameter.
   - Accepts a category only when it is a single supported value bound to the current care session generation.
   - Service cards store and navigate with their exact backend category key.

7. `mobile/src/components/property-care/RequestEditor.tsx`
   - Reads and updates the memory-only external draft store.
   - Restores the draft after component remount.
   - Displays recoverable confirmed and uncertain states.
   - Provides “Check my requests” and confirmation-protected discard/start-over controls for uncertain creation.
   - Clears private draft fields after confirmed creation while retaining the request ID long enough to recover a late success.

### Tests

8. `mobile/test/phase-4-agent.test.cjs`
   - Replaced the incorrect nested agency pagination mock with the real sibling envelope.
   - Added malformed metadata, UI pagination, empty state, retry/refresh, agency page reset, upload/refresh split, upload failure, and profile-only retry coverage.

9. `mobile/test/phase-5-care.test.cjs`
   - Added draft remount, session isolation, category validation/navigation, duplicate-tap, confirmed creation, definite rejection, uncertain outcome, immutable pending body, and no-photo-state coverage.
   - Existing authenticated private-photo cleanup and old-session tests remain unchanged and passing.

### Deliverable

10. `mobile/PHASE_6C_NATIVE_CORRECTNESS_IMPLEMENTATION_REPORT.md` — this report.

No protected fixture hash was updated because none of the approved Phase 6C implementation files is protected by `phase-4-protected.json`.

## H3 — Agency pagination

### Before

`agentApi.agencyListings` called the generic `get`, whose shared `unwrap` returned only `response.data.data`. The backend's sibling `meta` was discarded. Native code then treated the resulting listing array as `{ data, meta }` and failed while reading `result.meta.total`.

The old test passed because its mock placed `{ data, meta }` inside envelope `data`, a shape the backend does not emit.

### After

`mobile/src/features/agent/api.ts:17-27` parses an unknown response defensively and produces a controlled `Agency listings response is invalid.` error for null, missing, or malformed data/metadata.

`mobile/src/features/agent/api.ts:60-63` reads the complete Axios response only for this endpoint:

```text
HTTP envelope
├── data: Listing[]
└── meta: { total, page, limit, totalPages }
```

`mobile/src/components/agent/Tools.tsx:34-45` now:

- resets page to one when the agency identity/name changes;
- renders “No public listings for this agency” for an empty page;
- disables Previous while on page one or fetching;
- disables Next while fetching, without confirmed data, or at the final/zero page;
- retains the existing `Result` error/Retry behavior;
- remains refreshable through the Agent workspace's session-scoped pull-to-refresh.

The backend contract and protected shared API client were not changed.

## H4 — Property Care draft and duplicate-submission safety

### Before

`RequestEditor` kept all fields and `uncertain`/`created` refs inside the component. `CareWorkspace` removes the editor on blur, background, route/view change, or unmount. Returning created a blank form and erased the uncertain marker.

The session mutation lock prevented a second request only while the original promise was pending. After an unknown timeout/failure settled, a remounted editor could send another create even if the backend had already persisted the first request.

### After

`mobile/src/features/property-care/request-draft.ts:50-112` maintains one memory-only store per `CareSession` object. The store survives screen lifecycle removal while the authenticated session remains current.

Draft lifecycle:

```text
ready
  ├── validation error before transport → ready
  └── submit → submitting
                  ├── server confirmation → confirmed + request ID
                  ├── HTTP 400/422 → ready with draft preserved
                  └── timeout/unknown response → uncertain with attempted draft preserved
```

While `submitting`, `uncertain`, or `confirmed`, form/category/instruction mutations are ignored. This prevents the displayed uncertain draft from diverging from the request that may have reached the server.

`mobile/src/components/property-care/RequestEditor.tsx:10-21` handles lifecycle outcomes:

- confirmed late response: private fields have already been cleared; the saved ID can open the confirmed request;
- uncertain response: submission controls are replaced by a warning, request-list navigation, and confirmation-protected discard;
- submitting: rapid taps are blocked by the store, component action guard, and existing session mutation lock;
- definite 400/422: draft remains available for correction and retry.

`mobile/src/features/property-care/session.ts:5-11` clears the old store before a sign-out, role change, account change, or new care session replaces it. Drafts cannot be read by the next account/session.

### Private photo lifecycle

The customer create form still creates the request before offering private photo upload. The new store contains no photo/file/URI fields.

Existing behavior remains:

- picker assets are local to the private upload call;
- downloaded private image bytes use the account/request/image-scoped React Query key;
- `gcTime: 0`, blur/background removal, unmount removal, authenticated transport, and old-session rejection remain intact;
- no photo bytes or URIs were added to persistent, public, or shared storage.

The customer creation form has category, property type, date, and time-slot options but no checklist. Those options are preserved. The technician completion checklist is a separate post-creation workflow and was not changed.

## M1 — Care category preselection

### Before

Each service card had the backend category key but called only `open('new')`. The editor ignored route category and initialized every request as Plumbing. Invalid/missing values were indistinguishable from a deliberately selected Plumbing service.

### After

`mobile/src/components/property-care/CareWorkspace.tsx:29-41` sends the selected key as a Router search parameter and stores it in the current session's draft before navigation.

`mobile/src/features/property-care/request-draft.ts:27-32` accepts the route value only when:

- it is a single string;
- it is one of the seven supported category keys; and
- its `careSession` marker matches the current session version.

Valid preselection initializes a new draft. A current same-session draft wins on navigation return, preserving manual edits. Missing, array-valued, stale-session, and invalid values retain the existing no-parameter default of Plumbing.

## M6 — Agency upload success versus refresh failure

### Before

The UI awaited:

```text
PATCH /agencies/manage/profile
then GET /users/profile
```

as one action. If PATCH succeeded and GET failed, the action displayed an overall failure, kept local file selections, skipped agency-query invalidation, and made a duplicate multipart upload likely on retry.

### After

`mobile/src/features/agent/agency-save.ts:10-20` establishes the PATCH response as the confirmation boundary.

On confirmed PATCH, `mobile/src/components/agent/Tools.tsx:42-43`:

- writes the returned agency to the private session cache;
- clears accepted fields, retained-gallery edits, and selected files;
- applies a valid profile only to the still-current agent session;
- records profile refresh failure as a separate warning;
- offers **Retry account refresh**, which calls only `GET /users/profile`.

If PATCH itself fails, the success callback does not run, the profile GET is not attempted, and local fields/files remain available for an explicit upload retry.

Account-switch safety continues to rely on the existing current-session checks and abort-aware agent mutation wrapper. No Phase 6B code was changed.

## Regression coverage

### Updated Phase 4 agent tests

- `phase-4-agent.test.cjs:144` — exact sibling `data`/`meta` envelope and request parameters.
- `:150` — null, missing, negative, invalid-page, and non-array response rejection.
- `:202` — initial page, next page, last page, page reset, zero-result empty state, and Retry.
- `:232` — Agent workspace pull-to-refresh invalidates the current private agent scope.
- `:250` — PATCH success plus profile success.
- `:265` — PATCH success plus profile failure, confirmed saved state, file retirement, and GET-only retry.
- `:287` — PATCH failure retains selected file and skips profile refresh.

### Updated Phase 5 Care tests

- `phase-5-care.test.cjs:105` — draft survives simulated blur/remount in memory and contains no photo state.
- `:119` — account/session switch clears and isolates drafts.
- `:128` — valid, missing, invalid, array-valued, and stale-session categories.
- `:139` — service card passes and stores the exact category.
- `:150` — rapid duplicate guard, confirmed creation, and private-field clearing.
- `:163` — definite 422 rejection preserves draft and permits correction/retry.
- `:170` — pending edits are blocked, unknown timeout becomes uncertain, remount retains the exact attempted draft, and a second create is refused.

Existing tests continue to cover private photo cache removal, authenticated transport, late old-account responses, and upload retry against an already-created request.

## Validation

### Final focused regression suite

Run from `mobile/`:

```powershell
node --test test/phase-4-agent.test.cjs test/phase-5-care.test.cjs
```

Result:

```text
tests 72
suites 0
pass 72
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 1255.9828
```

### Complete mobile suite

Run from `mobile/`:

```powershell
$testFiles = Get-ChildItem -LiteralPath 'test' -Filter '*.test.cjs' -File | Sort-Object Name | ForEach-Object FullName; node --test $testFiles
```

Result:

```text
tests 321
suites 0
pass 321
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 9028.4278
```

All existing Phase 1–6B tests remained present and passed. This result does not provide external code-review sign-off for Phase 6B.

### TypeScript

Run from `mobile/`:

```powershell
npm.cmd run typecheck
```

Result: exit code 0; `tsc --noEmit` emitted no diagnostics.

The mobile package has no lint script or installed lint command. No dependency was installed to create one.

### Protected-file integrity

Run from `mobile/`:

```powershell
node --test --test-name-pattern "only the approved protected entry changed|both approved entry replacements" test/phase-4-agent.test.cjs test/phase-5-care.test.cjs
```

Result:

```text
tests 2
suites 0
pass 2
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 819.2362
```

Direct SHA-256 comparisons also matched their pre-edit values:

| Protected file | SHA-256 | Result |
| --- | --- | --- |
| `mobile/src/features/auth/session-store.ts` | `EC711C963E0DD2FB354CB39B9FC253B3B995F96A7A537524F1934247A264A1D5` | unchanged |
| `mobile/src/lib/api-client.ts` | `0F9E58C4FB808B69E1B73DE5B71ADA16F35880546D28B7C69ABF480D83EBDE55` | unchanged |
| `mobile/test/fixtures/phase-4-protected.json` | `59C68F0CEFA7F36BA143BCDCFF24832C647F4AD2A8F138EF9E4AC87ADC9F2B2D` | unchanged; 144 entries |

The complete suite also ran all historical protected-file assertions successfully.

### Whitespace and Git state

Checks:

```powershell
git diff --check
git diff --cached --name-only
git status --short
```

An explicit trailing-whitespace scan was run across every changed source/test file because the pre-existing `mobile/` directory is wholly untracked and ordinary `git diff` cannot enumerate its contents.

Results:

- No trailing whitespace in changed source/test files.
- `git diff --check` produced no errors.
- `git diff --cached --name-only` produced no output.
- `git status --short` remained `?? mobile/`, matching the pre-existing untracked mobile tree.
- No files were staged or committed.

### Intermediate validation failures

The first focused run after initial implementation reported 70 tests: 67 passed and 3 failed. All three failures were in new test harness expectations:

- rendered `Page 1` text serialized as separate React children;
- the agency image picker was mocked under an alias while `Tools.tsx` imports `./Media` relatively.

The assertions/mocks were corrected without weakening behavior. The next run passed 70/70.

A second read-only review then found:

- a missing `objectId` stub in the new workspace-refresh test (36/37 Phase 4 tests passed in that intermediate run);
- null pagination envelopes needed the same controlled H3 error;
- in-flight Care fields could diverge from the captured request body.

Those issues were corrected, new assertions were added, and the final focused and full results are the green counts above.

## Remaining limitations and risks

1. The backend create-request contract has no idempotency key. The memory-only uncertain marker prevents replay while the app process and care session remain alive. Process termination or device restart loses that marker, so complete ambiguous-outcome deduplication cannot be guaranteed without a backend contract change.

2. An explicit uncertain-attempt discard allows the customer to start over after being warned to inspect the request list. The application cannot prove the earlier outcome under the current API.

3. Expo/the operating system owns the lifecycle of temporary image-picker provider files. Application source does not copy them into public/shared storage, but it also cannot prove when the provider deletes its temporary file.

4. No physical-device or emulator behavior was exercised. Router parameter behavior was implemented against the installed Expo Router API and official parameter guidance, then validated by source-level tests and TypeScript.

5. The technician completion checklist remains a separate post-creation component-local workflow. H4 preserved all fields/options in the audited customer request-creation flow and did not redesign technician operations.

## Restrictions confirmation

- No backend, website, database, API contract, or business-rule changes.
- No environment, secret, production configuration, package, or dependency changes.
- No migrations, seeders, database resets, destructive commands, or account creation.
- No APK build, Expo build, deployment, emulator, or physical-device testing.
- No protected hash-fixture update.
- No staged or committed files.
- No Phase 6D, 6E, or 6F work.

Implementation is complete and stops at Phase 6C pending review and explicit approval.
