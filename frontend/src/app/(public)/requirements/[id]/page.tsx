import type { Metadata } from "next";
import Navbar from "@/components/marketplace/Navbar";
import { RequirementDetail } from "@/components/marketplace/MarketplaceRequirements";

export const metadata: Metadata = { title: "Requirement Details | Ghar Safar" };

export default async function RequirementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <><Navbar showSearch /><RequirementDetail id={id} /></>;
}
