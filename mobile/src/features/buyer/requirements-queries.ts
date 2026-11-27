import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { createRequirement, getRequirement, getRequirements, updateRequirement, actRequirement, respondToRequirementOffer, startOfferConversation } from './requirements-api';
import { buyerQueries, buyerQueryKey } from './queries';
import { buyerRequest, isCurrentBuyerSession, type BuyerSession } from './session';
import { inquiriesQuery } from './messaging-queries';
import { canRespondToOffer, RequirementStateChanged, type BuyerRequirement, type ReceivedOffer, type RequirementAction, type RequirementInput, type RequirementPatch } from './requirements';

export const requirementsKey = (session: BuyerSession) => [...buyerQueryKey(session), 'requirements'] as const;
export const requirementsListKey = (session: BuyerSession) => [...requirementsKey(session), 'list'] as const;
export function requirementsQuery(session: BuyerSession) {
  return queryOptions({ queryKey: requirementsListKey(session), staleTime: 0, refetchOnMount: 'always',
    queryFn: ({ signal }) => buyerRequest(session, getRequirements, signal) });
}
export function requirementQuery(session: BuyerSession, id: string) {
  return queryOptions({ queryKey: [...requirementsKey(session), 'detail', id], staleTime: 0, refetchOnMount: 'always',
    queryFn: ({ signal }) => buyerRequest(session, (requestSignal) => getRequirement(id, requestSignal), signal) });
}

export type RequirementChange =
  | { action: 'create'; input: RequirementInput }
  | { action: 'edit'; id: string; input: RequirementPatch }
  | { action: RequirementAction; id: string }
  | { action: 'accept' | 'reject'; id: string; offerId: string }
  | { action: 'conversation'; id: string; propertyId: string; title: string };

const pending = new WeakSet<BuyerSession>();

async function refreshChanged(client: QueryClient, session: BuyerSession, id?: string, messaging = false) {
  const keys = [requirementsListKey(session), ...(id ? [requirementQuery(session, id).queryKey] : []), buyerQueries(session).overview.queryKey,
    ...(messaging ? [inquiriesQuery(session).queryKey] : [])];
  await Promise.all(keys.map((queryKey) => client.cancelQueries({ queryKey })));
  if (!isCurrentBuyerSession(session)) return;
  await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
}

function reconcileOffer(client: QueryClient, session: BuyerSession, id: string, saved: ReceivedOffer) {
  const update = (item: BuyerRequirement): BuyerRequirement => item.id !== id ? item : {
    ...item, offers: item.offers?.map((offer) => offer.id === saved.id ? saved : offer),
  };
  client.setQueryData<BuyerRequirement>(requirementQuery(session, id).queryKey, (item) => item ? update(item) : undefined);
  client.setQueryData<BuyerRequirement[]>(requirementsListKey(session), (items) => items?.map(update));
}

export async function changeRequirement(client: QueryClient, session: BuyerSession, change: RequirementChange) {
  if (pending.has(session)) throw new Error('A requirement change is already in progress.');
  pending.add(session);
  const id = change.action === 'create' ? undefined : change.id;
  try {
    const result = await buyerRequest(session, async (signal) => {
      switch (change.action) {
        case 'create': return createRequirement(change.input, signal);
        case 'edit': return updateRequirement(change.id, change.input, signal);
        case 'accept': case 'reject': {
          const current = await getRequirement(change.id, signal);
          const offer = current.offers?.find((offer) => offer.id === change.offerId);
          if (!offer || !canRespondToOffer(current, offer)) throw new RequirementStateChanged();
          return respondToRequirementOffer(change.id, change.offerId, change.action, signal);
        }
        case 'conversation': return startOfferConversation(change.propertyId, change.title, signal);
        default: return actRequirement(change.id, change.action, signal);
      }
    });
    if (!isCurrentBuyerSession(session)) return;
    // Cancel background reads before applying any confirmed offer response.
    await Promise.all([client.cancelQueries({ queryKey: requirementsListKey(session) }), id ? client.cancelQueries({ queryKey: requirementQuery(session, id).queryKey }) : undefined]);
    if (!isCurrentBuyerSession(session)) return;
    if ((change.action === 'accept' || change.action === 'reject') && result && typeof result === 'object' && 'requirementId' in result) {
      reconcileOffer(client, session, change.id, result);
    }
    if (change.action === 'delete') client.removeQueries({ queryKey: requirementQuery(session, change.id).queryKey, exact: true });
    await refreshChanged(client, session, id, change.action === 'accept' || change.action === 'conversation');
    return { result };
  } catch (error) {
    // Conflicts, timeouts, and partial failures must revalidate server state, never infer a status.
    if (isCurrentBuyerSession(session)) await refreshChanged(client, session, id, change.action === 'accept' || change.action === 'conversation');
    throw error;
  } finally {
    pending.delete(session);
  }
}
