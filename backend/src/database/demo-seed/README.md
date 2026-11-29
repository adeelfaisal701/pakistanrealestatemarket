# Ghar Safar Phase 6 demo and test seeder

This command prepares a fictional Lahore dataset for a dedicated local MongoDB replica set. Use it after the local database is approved and provisioned. It is separate from app startup, deployment, index migration, and production admin provisioning.

## Fixture inventory

| Records | First run | What to inspect |
| --- | ---: | --- |
| Accounts | 12 | 1 administrator, 6 agents, 3 buyers, 2 technicians |
| Agencies | 3 | Two associated agents per agency, logos, covers, verification applicants, credit managers |
| Properties, advertisements | 18 / 17 | 12 initially public listings, one unadvertised inventory record, five other non-public ad scenarios |
| Availability events | 21 | Publication, confirmation, expiry, and renewal history |
| Development projects | 2 | Published launched and coming-soon projects |
| Verification requests | 8 | Three approved agents, one pending, one rejected, one approved agency, one resubmitted agency, one designated agency applicant ready to submit |
| Credit wallets, ledger entries | 6 / 7 | 3 personal and 3 agency wallets, with assignment, adjustment, and credit revocation history |
| Technician profiles, maintenance requests | 2 / 6 | Pending, under review, offered, accepted, in progress, and completed with customer feedback |
| Account notifications, buyer Marketplace notifications | 29 / 2 | Read and unread examples, routed to the affected account, with push delivery disabled for the fixtures |
| Ownership manifest entries | 133 | One entry per record in the tables above |

The six listing categories are houses, plots, flats, shops, commercial premises, and plazas. Shops and plazas use the application's supported `Commercial` type. The schema has one area/unit pair and no dedicated floor or covered-area field. Descriptions carry relevant layout facts. Address examples are synthetic and the public projection still shows only locality. Agency association uses the existing agency-name relationship. Credit-manager and verification-applicant references use their respective wallet and verification schemas.

## Accounts

Every email below ends in `@ghar-safar-demo.example`. All use the synthetic password you provide through `DEMO_SEED_PASSWORD`. The seeder does not print it. The admin uses the same insert-only, bcrypt cost-12 pattern as the existing provisioning utility. Other logins use bcrypt cost 10. The seeder refuses an unrelated account with the same email and preserves all existing credentials.

| Role | Login names | Scenarios |
| --- | --- | --- |
| Admin | `admin` | Local review and moderation, Property Care dispatch, synthetic wallet administration |
| Agent | `sana`, `hamza`, `zoya` | Approved accounts with live properties, separate agency credit manager assignments |
| Agent | `bilal`, `iman`, `rehan` | Pending review, rejected and eligible to resubmit, never submitted |
| Buyer | `maria`, `yasir`, `haniya` | Buyer and Property Care views |
| Technician | `adeel`, `usman` | Plumbing and electrical/AC assignments |

## Device walkthrough once a safe backend is available

1. As Sana, open My Ads. Inspect Garden court house, Canal-side two-bedroom flat, and Renewal practice townhouse. Use Hamza to inspect the expiry reminder on Park-facing corner plot and resume the paused flat.
2. As Zoya, confirm Market frontage shop and verify its expiry stays fixed. As Sana, renew Renewal practice townhouse and verify the new 14-day term. Zoya's Daylit studio office has a prior expiry and a completed renewal in its history.
3. Check Sana's approved profile, Bilal's pending review, Iman's rejection and resubmission action, and Rehan's empty verification state. Compare the three agency review states. Open the synthetic evidence as its applicant or the admin.
4. Check Sana's agent and agency ledgers and Zoya's zero balances. Confirm disabled package controls and policy messaging. Credit amounts are administrative training credits, separate from promotion prices.
5. Browse normal-ranked properties and confirm that the expired, paused, hidden, removed, archived, and inventory-only cases are absent. The public ranking and promotion lifecycle specs cover Featured, Prime, Elite, expired, inactive, suspended, and revoked promotions offline with isolated fixtures. The seeded database contains zero activation purchases and no package settings. Paid badges, promotion notifications, and priced insufficient-credit rejections require approved pricing. The zero-credit wallets are available for balance UI tests.
6. Open read and unread availability, verification, credit, buyer Marketplace, and Property Care notifications. Confirm navigation stays within the active account. Adeel can open and accept the offered plumbing job in Property Care.

The listing dates are relative to the first successful insert. Re-running preserves expiry, moderation, credentials, and all changes made during testing. Use a fresh, separately approved test database instance to repeat the initial timeline.

## Images

The checked-in synthetic artwork lives in `assets/`. Its `manifest.json` maps stable keys to 44 WebP files, including 18 active property covers, the earlier commercial frontage image, four property gallery photos, six portraits, three agency logos, three agency covers, three agency gallery photos and six category photos. The Coming Soon city art is separate. The seeder produces deterministic runtime PNGs and records referenced filenames, checksums and privacy scope in the seed ownership manifest. The gallery assets and revised vacant-lot cover have their own keys, leaving previously published media filenames available to existing references.

For the dedicated test backend, point `PROPERTY_IMAGE_STORAGE_DIR` at `backend/uploads/ghar-safar-phase6-test/property-images` using its absolute path. Use the backend's default local public image base `/api/v1`. Set `MAINTENANCE_IMAGE_STORAGE_DIR` to the absolute path of `backend/uploads/ghar-safar-phase6-test/maintenance-private`. The verification document lives in that private directory's `verification` child and has no public URL. These are settings for a dedicated local test process only. The seeder does not change environment files.

## Future execution

Prepare the schema collections and their unique indexes on the dedicated replica set under a separate, approved setup. The seeder refuses missing collections or required unique indexes. Include the empty `ghar_safar_phase6_seed_manifest` collection. You can list the application collection names from `demo-records.ts` via disconnected Mongoose models. Do not point a backend at the test database with automatic schema creation or index creation enabled.

From `backend/`, use:

```powershell
$env:NODE_ENV = 'test'
$env:ALLOW_DEMO_SEED = 'true'
$env:DEMO_SEED_URI = 'mongodb://127.0.0.1:27167/ghar_safar_phase6_test?replicaSet=gharSafarPhase6Test&directConnection=true'
$env:DEMO_SEED_PASSWORD = '<choose a new local-only password>'
npm.cmd run seed:demo -- --confirm-database=ghar_safar_phase6_test
```

The URI must match this shape. Use the dedicated port configured on your machine. The URI and live MongoDB handshake must identify the same single loopback member, writable primary, and named replica set. The command rejects remote overrides, production markers, user-info in the URI, SRV URIs, and missing confirmation before connecting. It reads neither `backend/.env` nor `MONGODB_URI`. Passwords require at least 12 characters and no more than 72 UTF-8 bytes.

On a fresh prepared database the command reports created counts. On a successful replay it reports unchanged counts. Records and ownership markers commit in one transaction. Conflicts and ownership gaps stop the run. Existing records are preserved. Verified media files may remain after a failed database transaction and are reused on retry. Offline schema, fixture, and guard checks run with `npm.cmd run test:demo-seed`.

The legacy cleanup command is retired. To assess old fixtures, review the old `demo_seed_manifest` and exact IDs in a verified local database, audit dependent records and media, and approve a separate cleanup or use a newly prepared local database. The new seeder neither adopts nor removes legacy records. Replaying an already-owned dataset also leaves its image references in place. Existing references need a separately reviewed update if the newer artwork is desired.

For a future cleanup, first verify the fixture manifest and record IDs. Review record dependencies and preserve push installations, unrelated analytics and any other unrelated documents. Collect all surviving references, including URLs and nested references, in the same maintenance window. After an authorized record cleanup commits, recheck those references, directory scope, file type and file checksums before deleting files. The pure `removableMedia` planner skips shared, unverified and conflicting files. It returns no candidates without a complete reference inventory. Historical manifests without media ownership need a separate ownership audit. There is no delete command in this module.
