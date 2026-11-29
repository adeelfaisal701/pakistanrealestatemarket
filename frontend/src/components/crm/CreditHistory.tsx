import type { CreditHistory as History } from "@/lib/promotion-credits";

export function CreditHistory({ history, setPage, busy, onInspectAdvertisement }: { history: History; setPage: (page: number) => void; busy?: boolean; onInspectAdvertisement?: (id: string) => void }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Transaction history</h2>
      {history.items.length ? <ul className="space-y-2">
        {history.items.map((entry) => <li key={entry.id} className="rounded-lg border border-slate-500 p-3">
          <p className="capitalize">{entry.operation.replaceAll("_", " ")} · {entry.amount > 0 ? "+" : ""}{entry.amount.toLocaleString()} credits</p>
          <p className="text-sm">Balance {entry.balanceBefore.toLocaleString()} → {entry.balanceAfter.toLocaleString()}</p>
          <p className="break-words text-sm">{entry.reason}</p>
          <p className="text-sm">{new Date(entry.occurredAt).toLocaleString()}</p>
          {entry.advertisementId && <p className="break-all text-xs">Advertisement {entry.advertisementId}</p>}
          {entry.advertisementId && onInspectAdvertisement && <button type="button" className="underline" disabled={busy} onClick={() => onInspectAdvertisement(entry.advertisementId!)}>Inspect promotion</button>}
          {entry.originalTransactionId && <p className="break-all text-xs">Original activation {entry.originalTransactionId}</p>}
          {entry.promotionExpiresAt && <p className="text-xs">Promotion expiry {new Date(entry.promotionExpiresAt).toLocaleString()}</p>}
          {entry.actorId && <p className="break-all text-xs">Actor {entry.actorId}</p>}
          {entry.key && <p className="break-all text-xs">Reference {entry.key}</p>}
        </li>)}
      </ul> : <p>No credit transactions yet.</p>}
      <div className="flex gap-3">
        <button type="button" className="underline disabled:opacity-50" disabled={busy || history.page === 1} onClick={() => setPage(history.page - 1)}>Previous transactions</button>
        <button type="button" className="underline disabled:opacity-50" disabled={busy || !history.hasMore} onClick={() => setPage(history.page + 1)}>Next transactions</button>
      </div>
    </section>
  );
}
