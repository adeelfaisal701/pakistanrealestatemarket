import Navbar from "@/components/marketplace/Navbar";
import { ConversationThread } from "@/components/marketplace/RequirementConversations";

export default async function RequirementConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <><Navbar showSearch /><ConversationThread id={id} /></>;
}
