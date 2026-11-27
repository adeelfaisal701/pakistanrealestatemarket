import { apiClient, unwrap, type ApiEnvelope } from '@/lib/api-client';
import { normalizePublicProperty, type MarketplaceProperty, type PublicPropertyRecord } from '@/types/marketplace';
import { isMongoObjectId } from '@/features/property-details/presentation';
import { supportedSearchFilters, type SavedSearch, type SavedSearchInput, type SavedSearchPatch } from './saved-search';

export type SavedPropertySort = 'recent' | 'price_asc' | 'price_desc';
export interface SavedProperty {
  propertyId: string;
  savedAt?: string;
  property: MarketplaceProperty;
}
export interface SavedPropertiesPage {
  items: SavedProperty[];
  total: number;
}

const propertiesPath = '/buyer/saved-properties';
const searchesPath = '/buyer/saved-searches';

function listing(record: PublicPropertyRecord) {
  if (!record || !isMongoObjectId(record._id) || !record.title || !record.purpose || !record.propertyType || !Number.isFinite(record.price)) {
    throw new Error('A listing could not be loaded. Please try again.');
  }
  return normalizePublicProperty(record);
}

export async function getSavedProperties(sort: SavedPropertySort, signal: AbortSignal): Promise<SavedPropertiesPage> {
  const data = await unwrap(apiClient.get<ApiEnvelope<{ items: (Omit<SavedProperty, 'property'> & { property: PublicPropertyRecord })[]; total: number }>>(
    propertiesPath, { params: { sort }, signal },
  ));
  if (!data || !Array.isArray(data.items) || !Number.isSafeInteger(data.total) || data.total < 0) {
    throw new Error('Saved properties could not be loaded. Please try again.');
  }
  return { total: data.total, items: data.items.map(({ propertyId, savedAt, property }) => ({ propertyId, savedAt, property: listing(property) })) };
}

export async function getSavedPropertyIds(signal: AbortSignal) {
  const ids = await unwrap(apiClient.get<ApiEnvelope<string[]>>(`${propertiesPath}/ids`, { signal }));
  if (!Array.isArray(ids) || !ids.every(isMongoObjectId)) throw new Error('Saved property status could not be loaded. Please try again.');
  return ids;
}

export function addSavedProperty(propertyId: string, signal: AbortSignal) {
  return unwrap(apiClient.post<ApiEnvelope<{ id: string; propertyId: string; property: PublicPropertyRecord; createdAt?: string }>>(
    propertiesPath, { propertyId }, { signal },
  ));
}

export function removeSavedProperty(propertyId: string, signal: AbortSignal) {
  return unwrap(apiClient.delete<ApiEnvelope<{ deleted: boolean; propertyId: string }>>(`${propertiesPath}/${encodeURIComponent(propertyId)}`, { signal }));
}

export async function getSavedSearches(signal: AbortSignal) {
  const data = await unwrap(apiClient.get<ApiEnvelope<SavedSearch[]>>(searchesPath, { signal }));
  if (!Array.isArray(data)) throw new Error('Saved searches could not be loaded. Please try again.');
  return data;
}

export function createSavedSearch(input: SavedSearchInput, signal: AbortSignal) {
  return unwrap(apiClient.post<ApiEnvelope<SavedSearch>>(
    searchesPath, { name: input.name, filters: supportedSearchFilters(input.filters), frequency: input.frequency }, { signal },
  ));
}

export function updateSavedSearch(id: string, patch: SavedSearchPatch, signal: AbortSignal) {
  const { name, filters, frequency, alertsEnabled } = patch;
  return unwrap(apiClient.patch<ApiEnvelope<SavedSearch>>(`${searchesPath}/${encodeURIComponent(id)}`, {
    name, filters: filters === undefined ? undefined : supportedSearchFilters(filters), frequency, alertsEnabled,
  }, { signal }));
}

export function deleteSavedSearch(id: string, signal: AbortSignal) {
  return unwrap(apiClient.delete<ApiEnvelope<{ deleted: boolean; id: string }>>(`${searchesPath}/${encodeURIComponent(id)}`, { signal }));
}

export async function getBuyerRecommendations(signal: AbortSignal) {
  const data = await unwrap(apiClient.get<ApiEnvelope<{ items: PublicPropertyRecord[]; personalized: boolean }>>('/buyer/recommendations', { signal }));
  if (!data || !Array.isArray(data.items) || typeof data.personalized !== 'boolean') {
    throw new Error('Recommendations could not be loaded. Please try again.');
  }
  const seen = new Set<string>();
  const items: MarketplaceProperty[] = [];
  for (const record of data.items) {
    const property = listing(record);
    if (seen.has(property.id)) continue;
    seen.add(property.id);
    items.push(property);
  }
  return { items, personalized: data.personalized };
}
