import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { buyerQueries, buyerQueryKey, buyerRecommendationsKey } from './queries';
import { buyerRequest, isCurrentBuyerSession, type BuyerSession } from './session';
import {
  addSavedProperty, removeSavedProperty, getSavedProperties, getSavedPropertyIds, getBuyerRecommendations,
  getSavedSearches, createSavedSearch, updateSavedSearch, deleteSavedSearch,
  type SavedPropertiesPage, type SavedPropertySort,
} from './saved-api';
import type { SavedSearch, SavedSearchInput, SavedSearchPatch } from './saved-search';

const savedListKey = (session: BuyerSession) => [...buyerQueryKey(session), 'saved-properties'] as const;
export const savedPropertyMutationKey = (session: BuyerSession, id: string) => [...buyerQueryKey(session), 'save-property', id] as const;

export function savedPropertiesQuery(session: BuyerSession, sort: SavedPropertySort) {
  return queryOptions({
    queryKey: [...savedListKey(session), sort],
    queryFn: ({ signal }) => buyerRequest(session, (requestSignal) => getSavedProperties(sort, requestSignal), signal),
  });
}

export function savedPropertyIdsQuery(session: BuyerSession) {
  return queryOptions({
    queryKey: [...buyerQueryKey(session), 'saved-property-ids'],
    queryFn: ({ signal }) => buyerRequest(session, getSavedPropertyIds, signal),
    staleTime: 5 * 60_000,
  });
}

export function savedSearchesQuery(session: BuyerSession) {
  return queryOptions({
    queryKey: [...buyerQueryKey(session), 'saved-searches'],
    queryFn: ({ signal }) => buyerRequest(session, getSavedSearches, signal),
  });
}

export function recommendationsQuery(session: BuyerSession) {
  return queryOptions({
    queryKey: buyerRecommendationsKey(session),
    queryFn: ({ signal }) => buyerRequest(session, getBuyerRecommendations, signal),
  });
}

function derivedKeys(session: BuyerSession) {
  return [buyerQueries(session).overview.queryKey, buyerRecommendationsKey(session)];
}

export async function changeSavedProperty(client: QueryClient, session: BuyerSession, id: string, save: boolean) {
  if (save) await buyerRequest(session, (signal) => addSavedProperty(id, signal));
  else await buyerRequest(session, (signal) => removeSavedProperty(id, signal));

  const idsKey = savedPropertyIdsQuery(session).queryKey;
  const listKey = savedListKey(session);
  const derived = derivedKeys(session);
  await Promise.all([idsKey, listKey, ...derived].map((queryKey) => client.cancelQueries({ queryKey })));
  if (!isCurrentBuyerSession(session)) return;

  const ids = client.getQueryData<string[]>(idsKey);
  if (ids) {
    client.setQueryData<string[]>(idsKey, (current) => {
      if (!current) return undefined;
      if (!save) return current.filter((item) => item !== id);
      return current.includes(id) ? current : [...current, id];
    });
  } else {
    // An initial read may have been cancelled above. Fetch the full ID set
    // for active controls rather than populating a partial set from one write.
    void client.invalidateQueries({ queryKey: idsKey });
  }
  if (save) {
    void client.invalidateQueries({ queryKey: listKey });
  } else {
    client.setQueriesData<SavedPropertiesPage>({ queryKey: listKey }, (page) => {
      if (!page) return page;
      const items = page.items.filter((item) => item.propertyId !== id);
      return items.length === page.items.length ? page : { items, total: page.total - (page.items.length - items.length) };
    });
    // A different sort may have started loading while the deletion was pending.
    void client.refetchQueries({ queryKey: listKey, type: 'active', predicate: (query) => query.state.data === undefined });
  }
  for (const queryKey of derived) void client.invalidateQueries({ queryKey });
}

const pendingSearchWrites = new WeakSet<BuyerSession>();
type SavedSearchChange =
  | { action: 'create'; input: SavedSearchInput }
  | { action: 'update'; id: string; patch: SavedSearchPatch }
  | { action: 'delete'; id: string };

export async function changeSavedSearch(client: QueryClient, session: BuyerSession, change: SavedSearchChange) {
  if (pendingSearchWrites.has(session)) throw new Error('Wait for the current saved search change to finish.');
  pendingSearchWrites.add(session);
  try {
    const saved = await buyerRequest(session, async (signal) => {
      switch (change.action) {
        case 'create': return await createSavedSearch(change.input, signal);
        case 'update': return await updateSavedSearch(change.id, change.patch, signal);
        case 'delete': await deleteSavedSearch(change.id, signal); return undefined;
      }
    });
    const searchesKey = savedSearchesQuery(session).queryKey;
    const keys = [searchesKey, ...derivedKeys(session)];
    await Promise.all(keys.map((queryKey) => client.cancelQueries({ queryKey })));
    if (!isCurrentBuyerSession(session)) return;

    client.setQueryData<SavedSearch[]>(searchesKey, (items) => {
      if (!items) return undefined;
      if (change.action === 'delete') return items.filter((item) => item.id !== change.id);
      if (!saved) return items;
      if (change.action === 'update') return items.map((item) => item.id === saved.id ? saved : item);
      return [saved, ...items.filter((item) => item.id !== saved.id)];
    });
    for (const queryKey of keys) void client.invalidateQueries({ queryKey });
  } finally {
    pendingSearchWrites.delete(session);
  }
}
