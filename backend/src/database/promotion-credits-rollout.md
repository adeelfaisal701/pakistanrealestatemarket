# Promotion credits rollout

Featured, Prime and Elite are separate from the existing third-party sponsored campaigns. There are no preconfigured credit costs. All three packages remain unavailable until an authorized admin enters an approved whole-credit price and enables the package in the Promotion Credits dashboard. Each price change increments the version, and a stale selection must be refreshed before activation.

Each agent and each agency has a separate wallet. An admin designates an active, complete agent associated with the agency to manage its wallet. This delegation is separate from Phase 2 verification. The delegate can spend agency credits only on advertisements they own. An agency needs a designated manager before credit assignment so the allocation can be routed to the appropriate account.

Activation stores the package on the existing advertisement and charges at most once for its current publication. The package uses the listing publication expiry already enforced by Phase 1. After an explicit listing renewal, the owner may purchase a package for the new publication. Historical activations stay in the ledger. This phase leaves public ranking, sponsored campaign delivery and promotion refunds outside the activation path.

Run the existing schema index migration against a dedicated MongoDB replica set and verify the wallet unique index, actor and request-key unique index, account history index, and package unique index before enabling access. Wallet mutation, activation and ledger insertion require MongoDB transaction support. The application has no non-transactional fallback.

Before production rollout, verify concurrent assignments and activations, a failed ledger insert, retry after a lost response, and concurrent moderation against the dedicated database. Check the signed ledger totals against the final wallet balances and confirm the expected approved production price for each package. Production index changes require explicit approval. No existing balances or promotions require a data backfill.

## Phase 4 Marketplace ranking

The public properties endpoint applies its existing search filters first, then checks the linked advertisement against the publication, inventory, ownership and expiry rules. Rank is Elite, Prime, Featured, then Normal. The price sorts order matches by price within each tier. Newest and the existing featured sort option order each tier by creation date. The property ID breaks remaining ties. The legacy featured flag remains in the response and has no effect on rank.

A promotion must refer to the advertisement's current publication, have a valid activation timestamp and transaction reference, and remain inside both its own expiry and the advertisement's validity. Explicitly inactive or revoked promotion metadata receives no priority. Disabling a package suspends priority for that tier while the package is disabled. It leaves the original activation and credit ledger intact.

MongoDB joins filtered properties to advertisements using the existing unique propertyId index. The query computes rank in the database, sorts narrow rows, and then uses one facet for the page and total count. It reads full public listing fields and populates agent display fields only for the requested page. The sort can spill to disk. No index additions or backfill are planned. Verify execution plans and latency on a dedicated database using broad filters, selective filters, and deep pages before rollout. Offset page boundaries can move when listings or promotion states change between requests.

## Phase 5 promotion terms and pending credit policy

New paid activations use the approved standard terms of 3 days for Featured, 7 days for Prime, and 15 days for Elite. The effective term ends at the earlier of the standard deadline and the current listing expiry. For example, a new Elite promotion on a listing with 14 days remaining ends after 14 days. Initial activation still charges the configured whole-credit package price. Previously purchased promotions keep their recorded expiry, and their public eligibility remains bounded by the linked publication. A disabled package is suspended for ranking and continues to run down its recorded term.

### Proposed conversion for review

Approve the treatment of clipped terms, the duration transfer, the rounding, the refund eligibility conditions, and the permitted direction of a credit adjustment before enabling any financial changes. The examples below are symbolic. F, P, and E are approved whole-credit prices, which have yet to be supplied.

- Use the amount actually paid or booked for the current segment from the immutable ledger. Let D be its effective term, R its remaining eligible time, and A the advertisement's remaining validity. Use integer milliseconds for time. Accrue consumed value across the charged term and never credit it back.
- Proposed unused credit is floor(Paid * R / D). Proposed replacement time is T = min(R, target standard term, A). The replacement cost is ceil(target price * T / target standard term). Proposed wallet delta is unused credit minus replacement cost. Store the replacement cost and T as the new segment's accrual basis so later requests cannot return any consumed value twice. Use integer arithmetic with overflow-safe intermediates.
- Proposed refund on eligible revocation is the same unused credit, issued once against the last paid segment and original activation. Approval is required for which revocation reasons qualify, whether disabling a package qualifies, the treatment of clipped initial sales, and whether an upgrade may return credits or a downgrade may require a charge when the configured rates cross. No financial calculation is currently exposed or performed.

| Example | Remaining time and proposed outcome |
| --- | --- |
| Featured to Prime | One day used from a 3-day Featured term. Transfer at most 2 days. Unused value is floor(2F/3). Replacement costs ceil(2P/7). Their difference is the provisional wallet delta. |
| Prime to Elite | Two days used from a 7-day Prime term. Transfer at most 5 days. Unused value is floor(5P/7). Replacement costs ceil(5E/15). Their difference is the provisional wallet delta. |
| Elite to Featured | Four days used from a 14-day Elite term clipped by listing expiry. Ten days remain, of which at most 3 transfer. Unused value is floor(10E/14). Replacement costs F. Their difference is the provisional wallet delta. |

### Operational behavior

Owners and designated agency credit managers can inspect promotion terms and available target packages. Change requests fail before entering a write transaction. Automatic credit returns are disabled. An admin may separately revoke a still-current, unexpired paid promotion after entering a reason and explicitly acknowledging that no credits will be returned. Its zero-value ledger event references the paid activation and leaves the balance unchanged. Any approved manual correction uses the existing audited adjustment workflow.

Existing indexes cover the idempotency and account history keys used by revocation. There is no schema backfill or new index. Verify duplicate revocation, concurrent revocation and wallet adjustments, a stale activation ID after listing renewal, and rollback against a dedicated MongoDB replica set before rollout. Obtain approval for the conversion policy and the three package prices before implementing or enabling financial changes.
