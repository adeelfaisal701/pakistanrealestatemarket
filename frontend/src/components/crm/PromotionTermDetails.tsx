import type { PromotionTerm } from "@/lib/promotion-credits";

export function PromotionTermDetails({ promotion, showPolicy = false }: { promotion: PromotionTerm; showPolicy?: boolean }) {
  const { status, expiresAt, remainingMs, targetPackages } = promotion;
  const minutes = Math.ceil(remainingMs / 60_000);
  return (
    <div className="space-y-1 text-sm">
      <p className="capitalize">{promotion.package} · {status}</p>
      {expiresAt && <p>Promotion expiry {new Date(expiresAt).toLocaleString()}</p>}
      {remainingMs > 0 && <p>Remaining {Math.floor(minutes / 1440)}d {Math.floor(minutes % 1440 / 60)}h {minutes % 60}m</p>}
      {showPolicy && <>
        {targetPackages.length > 0 && <p>Available packages {targetPackages.map((item) => item.name + " (" + item.direction + ")").join(", ")}</p>}
        <p>{promotion.policyMessage}</p>
        <p>Credit adjustment and eligible return are pending policy approval.</p>
      </>}
    </div>
  );
}
