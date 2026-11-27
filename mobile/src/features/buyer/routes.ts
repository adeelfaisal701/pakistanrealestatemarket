import type { Href } from 'expo-router';
import { searchPrefill } from './search-prefill';
import type { SavedSearchFilters } from './saved-search';

export type BuyerView = 'profile' | 'saved-properties' | 'saved-searches' | 'recommendations' | 'inquiries' | 'inbox' | 'requirements' | 'received-offers' | 'notifications';

export function buyerHref(view: BuyerView): Href {
  return { pathname: '/buyer', params: { view } };
}

export function buyerConversationHref(id: string, sessionVersion: number): Href {
  return { pathname: '/buyer', params: { view: 'conversation', id, buyerSession: String(sessionVersion) } };
}

export function buyerRequirementHref(view: 'requirement' | 'offer' | 'edit-requirement' | 'create-requirement', sessionVersion: number, id?: string, offerId?: string): Href {
  return { pathname: '/buyer', params: { view, buyerSession: String(sessionVersion), ...(id ? { id } : {}), ...(offerId ? { offerId } : {}) } };
}

export function savedSearchEditorHref(id?: string, fromMarketplace = false, prefill?: { filters: SavedSearchFilters; sessionVersion: number }): Href {
  return { pathname: '/buyer', params: { view: 'edit-search', ...(id ? { id } : {}), ...(fromMarketplace ? { source: 'marketplace' } : {}),
    ...(!id && fromMarketplace && prefill ? { ...searchPrefill(prefill.filters), buyerSession: String(prefill.sessionVersion) } : {}),
  } };
}
