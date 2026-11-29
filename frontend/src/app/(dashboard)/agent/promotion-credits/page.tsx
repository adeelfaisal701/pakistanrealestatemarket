import { PromotionCredits } from "@/components/crm/PromotionCredits";

export default async function CreditsPage({ searchParams }: { searchParams: Promise<{ kind?: string; advertisementId?: string }> }) {
  const { kind, advertisementId } = await searchParams;
  const account = kind === "agency" ? "agency" : "agent";
  const selected = advertisementId && /^[a-f\d]{24}$/i.test(advertisementId) ? advertisementId : undefined;
  return <PromotionCredits key={account + (selected ?? "")} kind={account} advertisementId={selected} />;
}
