import { queryOptions, type QueryClient } from '@tanstack/react-query';
import {
  getBuyerNotificationPreferences, getBuyerOverview, getBuyerProfile,
  updateBuyerNotificationPreferences, updateBuyerProfile,
  type BuyerNotificationPreferences, type BuyerProfilePatch,
} from './api';
import { buyerRequest, isCurrentBuyerSession, refreshBuyerIdentity, type BuyerSession } from './session';

export const buyerQueryKey = (session: BuyerSession) => ['private', 'buyer', session.accountId, session.version] as const;
export const buyerRecommendationsKey = (session: BuyerSession) => [...buyerQueryKey(session), 'recommendations'] as const;

export function buyerQueries(session: BuyerSession) {
  const key = buyerQueryKey(session);
  return {
    overview: queryOptions({
      queryKey: [...key, 'overview'],
      queryFn: ({ signal }) => buyerRequest(session, getBuyerOverview, signal),
    }),
    profile: queryOptions({
      queryKey: [...key, 'profile'],
      queryFn: ({ signal }) => buyerRequest(session, getBuyerProfile, signal),
    }),
    notifications: queryOptions({
      queryKey: [...key, 'notification-preferences'],
      queryFn: ({ signal }) => buyerRequest(session, getBuyerNotificationPreferences, signal),
    }),
  };
}

export async function saveBuyerProfile(client: QueryClient, session: BuyerSession, patch: BuyerProfilePatch) {
  const saved = await buyerRequest(session, (signal) => updateBuyerProfile(patch, signal));
  const queries = buyerQueries(session);
  await Promise.all([
    client.cancelQueries({ queryKey: queries.profile.queryKey }),
    patch.preferences ? client.cancelQueries({ queryKey: buyerRecommendationsKey(session) }) : undefined,
  ]);
  if (!isCurrentBuyerSession(session)) return;

  if (patch.name !== undefined || patch.email !== undefined) refreshBuyerIdentity(session, saved);
  client.setQueryData(queries.profile.queryKey, saved);
  void client.invalidateQueries({ queryKey: queries.profile.queryKey });
  void client.invalidateQueries({ queryKey: queries.overview.queryKey });
  if (patch.preferences) void client.invalidateQueries({ queryKey: buyerRecommendationsKey(session) });
}

export async function saveBuyerNotificationPreferences(
  client: QueryClient, session: BuyerSession, patch: Partial<BuyerNotificationPreferences>,
) {
  const saved = await buyerRequest(session, (signal) => updateBuyerNotificationPreferences(patch, signal));
  const queries = buyerQueries(session);
  await client.cancelQueries({ queryKey: queries.notifications.queryKey });
  if (!isCurrentBuyerSession(session)) return;

  client.setQueryData(queries.notifications.queryKey, saved);
  void client.invalidateQueries({ queryKey: queries.profile.queryKey });
}
