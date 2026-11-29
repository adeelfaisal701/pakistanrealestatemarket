import type { MarketplaceProperty } from "@/types/marketplace";

/** Public display only. The API derives this from the current active promotion term. */
export function PromotionBadge({ promotion }: { promotion: MarketplaceProperty["activePromotionPackage"] }) {
  if (promotion !== "prime" && promotion !== "elite") return null;
  const elite = promotion === "elite";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.08em] text-white shadow-sm ${elite ? "bg-[#6336C9]" : "bg-[#087E91]"}`}>{elite ? "Elite" : "Prime"}</span>;
}
