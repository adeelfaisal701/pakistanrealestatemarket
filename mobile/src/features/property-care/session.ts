import { useSession } from '@/features/auth/session-store';
import { clearCareRequestDraft } from './request-draft';
export interface CareSession { accountId: string; role: 'buyer' | 'technician'; version: number }
let serial = 0;
let active: { session: CareSession; abort: AbortController } | undefined;
function sync(state: ReturnType<typeof useSession.getState>) {
  const role = state.user?.role;
  const id = state.status === 'signedIn' && (role === 'buyer' || role === 'technician') ? state.user!.id : undefined;
  if (id === active?.session.accountId && role === active?.session.role) return;
  if (active) { clearCareRequestDraft(active.session); active.abort.abort(); }
  active = id ? { session: { accountId: id, role: role as CareSession['role'], version: ++serial }, abort: new AbortController() } : undefined;
}
sync(useSession.getState()); useSession.subscribe(sync);
export const currentCareSession = () => active?.session;
export const currentCare = (session: CareSession) => active?.session === session;
export const careKey = (s: CareSession) => ['private', 'property-care', s.role, s.accountId, s.version] as const;
export async function careRequest<T>(s: CareSession, request: (signal: AbortSignal) => Promise<T>, query?: AbortSignal) {
  if (!active || !currentCare(s) || query?.aborted) throw new Error('Property Care session ended.');
  const parent = active.abort.signal, controller = new AbortController(), abort = () => controller.abort();
  parent.addEventListener('abort', abort); query?.addEventListener('abort', abort);
  try { const result = await request(controller.signal); if (controller.signal.aborted || !currentCare(s)) throw new Error('Property Care session ended.'); return result; }
  finally { parent.removeEventListener('abort', abort); query?.removeEventListener('abort', abort); }
}
const pending = new WeakMap<CareSession, Set<string>>();
export async function careMutation<T>(session: CareSession, key: string, request: (signal: AbortSignal) => Promise<T>) {
  const locks = pending.get(session) ?? new Set<string>(); if (locks.has(key)) throw new Error('This action is already in progress.');
  pending.set(session, locks); locks.add(key);
  try { return await careRequest(session, request); } finally { locks.delete(key); }
}
