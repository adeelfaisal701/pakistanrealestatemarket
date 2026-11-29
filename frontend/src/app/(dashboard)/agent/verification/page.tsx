import { AgentVerification } from "@/components/crm/AgentVerification";

export default async function VerificationPage({ searchParams }: {
  searchParams: Promise<{ kind?: string }>;
}) {
  const { kind } = await searchParams;
  const selected = kind === "agency" ? "agency" : "agent";
  return <AgentVerification key={selected} kind={selected} />;
}
