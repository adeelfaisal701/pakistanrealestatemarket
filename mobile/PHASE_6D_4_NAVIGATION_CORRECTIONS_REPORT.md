# Phase 6D-4 — Navigation Corrections

## Executive summary

Phase 6D-4 replaces the confirmed native navigation placeholders with existing supported screens while retaining the current Expo Router guards, backend authorization, agent profile-completion rule, and Phase 6D-2 pending-destination workflow.

The Home maintenance entry now opens authenticated Property Care for buyers and the existing technician workspace for technicians, while signed-out users and agents retain the public website service page in the browser. The Home notification bell opens real-estate buyer notifications and preserves that exact destination for a signed-out user. All Post Property / Add Property entry points now open the existing agent editor for a complete agent, send incomplete agents through profile completion, and keep other roles outside the agent route. Signed-in agents and technicians no longer receive a buyer-only dead end on the save-search Coming Later screen. Agent agency and requirement tools now link only records with a valid property ID to the existing public property-detail screen.

No backend, website, API, database, product, private-location, Phase 6B, or Phase 6C behavior changed.

## Files changed

Created:

- `mobile/src/features/navigation/corrections.ts`
- `mobile/src/features/navigation/property-routes.ts`
- `mobile/test/phase-6d4-navigation-corrections.test.cjs`
- `mobile/PHASE_6D_4_NAVIGATION_CORRECTIONS_REPORT.md`

Modified:

- `mobile/src/components/marketplace/HomeHero.tsx`
- `mobile/src/components/marketplace/HomeSections.tsx`
- `mobile/src/components/marketplace/SiteFooter.tsx`
- `mobile/src/app/coming-later.tsx`
- `mobile/src/components/agent/Tools.tsx`
- `mobile/test/fixtures/phase-4-protected.json`

Only four legitimate hash literals changed in the protected inventory; all assertions and all other entries remain intact:

| Protected file | Previous SHA-256 | Current SHA-256 |
| --- | --- | --- |
| `src/app/coming-later.tsx` | `77B827A5886BF7A6F8B61F55C891110515A069DDAECDB480A6EF47619BE743C3` | `B8F98E0035E9F9D2506FE75D1E732392FFC61539B7A563F344C55478E0F6542B` |
| `src/components/marketplace/HomeHero.tsx` | `CD708FE0C74FE1982ABEAA3C28779536ED24A3BB16FC468B7763DD969EFF21EE` | `A5DAB1230EABC11C5F9B1A3D01576735723D493FE0D7D7A47CA812D3D180EBE3` |
| `src/components/marketplace/HomeSections.tsx` | `BDA5C208165E1D6184CDDEC6E32867ABF0A9BCA8C18279A7973717B10CD3187D` | `662BA73DED2442D2C99B4FB53824E7BB7C4BE4655D37844D4D9A1F25811B6890` |
| `src/components/marketplace/SiteFooter.tsx` | `A4C684123B17A8397C346C53929B8248A1F4F7C28387E822968F8477873F9F93` | `D049079868C8A9DAA8AED544275736FA5B1110C3B3DCE79B1A530B6AEFFC104C` |

## Navigation mappings

### Home Maintenance

| Session | Result |
| --- | --- |
| Signed out | Opens the fixed public `https://gharsafar.vercel.app/maintenance` page in the browser because there is no public native service catalogue. |
| Buyer | Opens `/care` with the active process-local `careSession` marker. |
| Technician | Opens `/technician` with the active process-local `careSession` marker. |
| Agent | Opens the same fixed public website service page because an agent cannot enter buyer or technician Care routes. |

The implementation does not expose `/care` or `/technician` as public screens. A failed browser handoff falls back to the existing honest Maintenance notice. Public website maintenance pages were not converted to native routes; no browser-only URL contract was changed.

### Buyer notification bell

| Session | Result |
| --- | --- |
| Signed out | Preserves exactly `https://gharsafar.vercel.app/buyer/notifications` through Phase 6D-2, then opens `/login`. |
| Buyer | Opens `/buyer?view=notifications` with the active process-local `buyerSession` marker. |
| Agent or technician | Returns to that account's existing guarded home instead of entering the buyer route. |

The external URL cannot supply a session marker. Phase 6D-2 revalidates role, account, authentication generation, and the current buyer session before restoration.

### Post Property and Add Property

The Home menu “Post Property”, Home CTA “Add Property Free”, and footer “Post Free Listing” share one production navigation action:

| Session | Result |
| --- | --- |
| Signed out | Preserves the allowlisted `/agent/add-property` descriptor and opens `/login`. |
| Complete agent | Opens `/agent?view=create` with the current process-local `agentSession` marker. |
| Incomplete agent | Opens the existing `/agent/profile-completion` route. |
| Buyer or technician | Opens the existing `/agent-required` access screen; the agent editor remains guarded. |

No new property-creation screen or workflow was introduced.

### Coming Later save-search entry

Buyers retain the existing redirect to the saved-search editor. Signed-out users retain the existing buyer sign-in prompt. Signed-in agents and technicians now see role-accurate messaging, a route back to their current guarded workspace, and a Marketplace action. No account-switch behavior was invented and their session remains active.

### Agent tools property details

- Public agency listings receive an “Open property details” action only when `_id` is a valid 24-character object ID.
- Eligible properties shown for client requirements receive the same action only when `id` is valid.
- Existing submitted offers receive an “Open offered property” action only when their attached property has a valid `_id` or `id`.
- Missing, array-shaped, malformed, path-like, or otherwise invalid identifiers render without a navigation action.
- Valid identifiers use the existing `propertyHref` production route builder and `/property/[id]` screen. No private-location data is added to the route.

## Role and security protections

- The root layout's buyer, agent, profile-completion, and technician `Stack.Protected` guards are unchanged.
- All action handlers read the live session again when pressed, avoiding navigation based only on a stale render.
- Signed-out notification and agent-create actions use Phase 6D-2 allowlisted descriptors, not arbitrary internal route strings.
- Restored destinations receive only current process-local session markers.
- Buyer and technician accounts cannot enter agent creation; agents and technicians cannot enter buyer notifications.
- Agent profile completion remains mandatory before listing creation.
- Property-detail links are public-record links and are emitted only for validated IDs.
- Backend authorization and record-access checks remain authoritative and unchanged.
- `/shared-location` and all private-location sharing behavior are untouched.

## Regression tests

`mobile/test/phase-6d4-navigation-corrections.test.cjs` contains eight tests covering:

1. Home Maintenance browser handoff for public/agent access and role-scoped native behavior for buyers and technicians.
2. Buyer notification routing with the active buyer marker and signed-out pending restoration.
3. Wrong-role notification rejection for agents and technicians.
4. Post Property / Add Property behavior for signed-out, complete-agent, incomplete-agent, buyer, and technician sessions.
5. All three production Home components using the corrected navigation action instead of placeholders.
6. Useful, role-correct Coming Later behavior for signed-in agents and technicians.
7. Agency, eligible-requirement, and offered-property detail routing plus invalid/missing ID rejection.
8. Preservation of the existing Expo Router protected guards and Phase 6D-2 restoration dependency.

The tests execute the production navigation modules and existing production route builders. Existing Phase 6D-2, Phase 6D-3, Phase 1, and Phase 4 tests were also exercised together.

## Validation results

### Focused Phase 6D-4 tests

```powershell
node --test test/phase-6d4-navigation-corrections.test.cjs
```

Result: **8 passed; 0 failed; 0 cancelled; 0 skipped; 0 todo** (`duration_ms 914.6687`).

### Combined existing navigation and agent regressions

```powershell
node --test test/phase-1-discovery.test.cjs test/phase-1-corrections.test.cjs test/phase-4-agent.test.cjs test/phase-6d2-auth-restoration.test.cjs test/phase-6d3-app-links.test.cjs test/phase-6d4-navigation-corrections.test.cjs
```

Result: **90 passed; 0 failed; 0 cancelled; 0 skipped; 0 todo** (`duration_ms 1458.9008`).

### Complete mobile suite

```powershell
$phaseTests = @(rg --files test -g '*.test.cjs' | Sort-Object); node --test $phaseTests
```

Result: **377 passed; 0 failed; 0 cancelled; 0 skipped; 0 todo** (`duration_ms 8888.0719`).

### TypeScript

```powershell
npm.cmd run typecheck
```

Result: exit code 0; `tsc --noEmit` completed without diagnostics.

The project has no `lint` package script and no local ESLint executable. Invoking a package runner could install or configure dependencies, which this phase prohibits, so lint was unavailable and was not run.

### Protected-file integrity

```powershell
node --test test/phase-1-discovery.test.cjs test/phase-2-contact-analytics.test.cjs test/phase-2-property-details.test.cjs test/phase-2-property-reporting.test.cjs test/phase-2-similar-properties.test.cjs test/phase-2-visitor-chat.test.cjs test/phase-3c-buyer.test.cjs test/phase-4-agent.test.cjs
```

Result: **130 passed; 0 failed; 0 cancelled; 0 skipped; 0 todo** (`duration_ms 1847.9505`). All updated protected hashes correspond exactly to the four intentionally changed Phase 6D-4 files.

Direct trailing-whitespace, conflict-marker, final-newline, fixture JSON, and changed-file checks passed. The inventory independently matched all 143 enforced hashes; the pre-existing, explicitly approved `src/app/agent/index.tsx` exception remains unchanged. `git diff --check` and `git diff --cached --check` passed. Root status remains `?? mobile/` because the complete mobile tree is pre-existing untracked content.

## Known limitations

- Public website maintenance service pages still have no equivalent public native catalogue; signed-out users and agents therefore use the fixed browser URL, with the honest notice as a handoff-failure fallback.
- Property records without a valid backend object ID remain deliberately non-clickable.
- No device-level navigation or Android build validation was performed.
- The entire pre-existing `mobile/` tree remains untracked from the repository root, so ordinary Git diff cannot isolate these edits from earlier mobile work.

## Out-of-scope confirmation

No backend, website, API contract, database, schema, business rule, dependency, environment, production configuration, private-location, `/shared-location`, Phase 6B, or Phase 6C change was made. No dependency installation, database operation, APK build, device test, deployment, Git staging, or commit was performed. Phase 6E and Phase 6F were not started.
