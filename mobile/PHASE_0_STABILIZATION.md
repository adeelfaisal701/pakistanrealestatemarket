# Phase 0 baseline stabilization

## HTTP policy

`test-api-policy.json` pins the existing test endpoints. Release HTTP requires
the matching profile embedded by `app.config.ts`, the existing
`EXPO_PUBLIC_ALLOW_LOCAL_HTTP_API=1` opt-in, and an exact API URL match:

| EAS profile | Approved HTTP API |
| --- | --- |
| `mobile-test-apk` | `http://10.0.2.2:5100/api/v1` |
| `mobile-test-phone` | `http://192.168.18.228:5100/api/v1` |

Other release profiles require HTTPS. App configuration rejects inherited HTTP
test flags on named non-test profiles and explicitly disables Android cleartext
traffic there. Test profiles enable cleartext only with their explicit opt-in.
The JavaScript API allowlist additionally restricts host, port, and path. Normal
local development retains emulator/loopback HTTP support; LAN HTTP requires the
designated phone-test profile. Credentials, query strings, and fragments are
rejected in the API base.

There is no production EAS profile or production URL added by this change.
Production validation uses a synthetic HTTPS URL in local tests.

## Recovery behavior

- SecureStore read errors show retry/sign-out recovery instead of an unresolved
  loading screen. Storage errors never display native error details.
- Missing tokens sign out; rejected/expired tokens sign out; network/server
  verification failures retain the stored session for retry.
- Login commits the token after metadata and attempts cleanup on persistence
  failure. Logout updates UI immediately, attempts every key deletion, and
  suppresses token reuse for the current process even if deletion fails.
- Pending restoration/login cannot reverse a later logout. If native deletion
  fails, persistence across a process restart cannot be guaranteed; the UI
  reports that logout is limited to the current app session.
- Font loading shows progress. Failure shows system-font recovery with Retry,
  which remounts the loader for the same existing font assets.
- Search displays only the current query's results. Cached results remain
  available on a failed refresh of that same query; different filters/pages do
  not inherit another query's listings. Route changes reset search state before
  requesting data. Query keys use the actual API parameters.
- Image failure state resets when the resolved URI changes.

## Local verification

Run from `mobile/`, using existing dependencies:

```sh
node --test test/baseline-stabilization.test.cjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
```

Tests use native failure doubles and an in-memory hook harness, plus the actual
Expo configuration resolver. They do not contact the backend or test Android
rendering. Emulator/phone launch, native font/storage behavior, and the final
APK's effective manifest still require device/build validation. No native
project regeneration or APK build was performed for Phase 0.

Expo Doctor, ESLint, and eslint-config-expo were not installed at verification.
`expo lint` would bootstrap configuration and dependencies, so it was not run.
Dependencies, package manifests, lockfiles, EAS profiles, and environment files
were preserved.
