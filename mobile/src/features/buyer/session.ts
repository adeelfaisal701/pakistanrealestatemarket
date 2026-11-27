import { useSession } from '@/features/auth/session-store';

export interface BuyerSession {
  accountId: string;
  version: number;
}

let version = 0;
let active: { session: BuyerSession; controller: AbortController } | undefined;

function syncBuyerSession({ status, user }: ReturnType<typeof useSession.getState>) {
  const accountId = status === 'signedIn' && user?.role === 'buyer' ? user.id : undefined;
  if (accountId === active?.session.accountId) return;

  active?.controller.abort();
  active = accountId ? { session: { accountId, version: ++version }, controller: new AbortController() } : undefined;
}

syncBuyerSession(useSession.getState());
useSession.subscribe(syncBuyerSession);

export function currentBuyerSession() {
  return active?.session;
}

export function isCurrentBuyerSession(session: BuyerSession) {
  return active?.session === session;
}

export async function buyerRequest<T>(
  session: BuyerSession,
  request: (signal: AbortSignal) => Promise<T>,
  querySignal?: AbortSignal,
): Promise<T> {
  const sessionSignal = active?.session === session ? active.controller.signal : undefined;
  if (!sessionSignal || querySignal?.aborted) throw new Error('The buyer request was cancelled.');

  const controller = new AbortController();
  const abort = () => controller.abort();
  sessionSignal.addEventListener('abort', abort);
  querySignal?.addEventListener('abort', abort);
  try {
    const data = await request(controller.signal);
    if (controller.signal.aborted) throw new Error('The buyer request was cancelled.');
    return data;
  } finally {
    sessionSignal.removeEventListener('abort', abort);
    querySignal?.removeEventListener('abort', abort);
  }
}

export function refreshBuyerIdentity(session: BuyerSession, identity: { name: string; email: string }) {
  if (!isCurrentBuyerSession(session)) return;
  // Apply the server-confirmed identity synchronously. Session restoration
  // already revalidates the stored bearer token and reloads the account.
  useSession.setState(({ user }) => user?.id === session.accountId && user.role === 'buyer'
    ? { user: { ...user, name: identity.name, email: identity.email } }
    : {});
}
