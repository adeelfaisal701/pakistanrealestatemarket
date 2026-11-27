import { CustomerTechnicianProfile } from "@/components/maintenance/customer/CustomerTechnicianProfile";

export default async function CareRequestTechnicianPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CustomerTechnicianProfile requestId={id} />;
}
