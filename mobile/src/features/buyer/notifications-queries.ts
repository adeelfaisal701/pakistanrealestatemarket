import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { BUYER_NOTIFICATIONS_LIMIT, getBuyerNotifications, markAllBuyerNotificationsRead, markBuyerNotificationRead } from './notifications-api';
import type { BuyerNotificationFeed } from './notifications';
import { buyerQueries, buyerQueryKey } from './queries';
import { buyerRequest, isCurrentBuyerSession, type BuyerSession } from './session';

export const buyerNotificationsKey = (session: BuyerSession) => [...buyerQueryKey(session), 'real-estate-notifications', BUYER_NOTIFICATIONS_LIMIT] as const;
export function buyerNotificationsQuery(session: BuyerSession) {
  return queryOptions({ queryKey: buyerNotificationsKey(session), staleTime: 0, refetchOnMount: 'always',
    queryFn: ({ signal }) => buyerRequest(session, getBuyerNotifications, signal) });
}

// Serialize single/bulk changes across surfaces, including the post-write refresh.
const pending = new WeakSet<BuyerSession>();
export async function readBuyerNotifications(client: QueryClient, session: BuyerSession, notificationId?: string) {
  if (pending.has(session)) throw new Error('A notification update is already in progress.');
  pending.add(session);
  try {
    const result = await buyerRequest<{ id: string; readAt: string } | { updated: number }>(session,
      (signal) => notificationId === undefined ? markAllBuyerNotificationsRead(signal) : markBuyerNotificationRead(notificationId, signal));
    const key = buyerNotificationsKey(session);
    const overviewKey = buyerQueries(session).overview.queryKey;
    await Promise.all([client.cancelQueries({ queryKey: key }), client.cancelQueries({ queryKey: overviewKey })]);
    if (!isCurrentBuyerSession(session)) return;
    if ('readAt' in result) {
      client.setQueryData<BuyerNotificationFeed>(key, (current) => current ? {
        ...current, items: current.items.map((item) => item.id === result.id ? { ...item, readAt: result.readAt } : item),
      } : undefined);
    }
    // Bulk returns a modified count, not row timestamps. Re-fetch, never invent dates or global counts.
    await Promise.all([
      client.invalidateQueries({ queryKey: key }),
      client.invalidateQueries({ queryKey: overviewKey }),
    ]);
    return result;
  } finally {
    pending.delete(session);
  }
}
