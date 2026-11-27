import { useSession } from '@/features/auth/session-store';
export interface AgentSession { accountId: string; version: number }
let version = 0;
let active: { session: AgentSession; controller: AbortController } | undefined;
function sync(state: ReturnType<typeof useSession.getState>) {
  const id = state.status === 'signedIn' && state.user?.role === 'agent' && state.user.profileComplete ? state.user.id : undefined;
  if (id === active?.session.accountId) return;
  active?.controller.abort();
  active = id ? { session: { accountId: id, version: ++version }, controller: new AbortController() } : undefined;
}
sync(useSession.getState());
useSession.subscribe(sync);
export const currentAgentSession = () => active?.session;
export const isCurrentAgentSession = (session: AgentSession) => active?.session === session;
export const agentKey = (session: AgentSession) => ['private', 'agent', session.accountId, session.version] as const;
export async function agentRequest<T>(session: AgentSession, request: (signal: AbortSignal) => Promise<T>, querySignal?: AbortSignal): Promise<T> {
  if (!active || active.session !== session || querySignal?.aborted) throw new Error('Agent session ended.');
  const parent = active.controller.signal;
  const controller = new AbortController();
  const abort = () => controller.abort();
  parent.addEventListener('abort', abort);
  querySignal?.addEventListener('abort', abort);
  try {
    const result = await request(controller.signal);
    if (controller.signal.aborted || !isCurrentAgentSession(session)) throw new Error('Agent session ended.');
    return result;
  } finally { parent.removeEventListener('abort', abort); querySignal?.removeEventListener('abort', abort); }
}
const locks = new WeakMap<AgentSession, Set<string>>();
export async function agentMutation<T>(session: AgentSession, key: string, request: (signal: AbortSignal) => Promise<T>) {
  const pending = locks.get(session) ?? new Set<string>();
  if (pending.has(key)) throw new Error('This action is already in progress.');
  locks.set(session, pending); pending.add(key);
  try { return await agentRequest(session, request); } finally { pending.delete(key); }
}
