import type { Metadata } from "next";
import Navbar from "@/components/marketplace/Navbar";
import { MarketplaceRequirementsList } from "@/components/marketplace/MarketplaceRequirements";

export const metadata: Metadata = {
  title: "Buyer Requirements | Ghar Safar",
  description: "Browse published property requirements from marketplace buyers.",
};

export default function RequirementsPage() {
  return <><Navbar showSearch /><MarketplaceRequirementsList /></>;
}
