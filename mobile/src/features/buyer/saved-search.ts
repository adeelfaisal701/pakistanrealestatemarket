import type { Href } from 'expo-router';
import { PROPERTY_TYPES, PURPOSES } from './profile-form';

export const SEARCH_FILTERS = [
  'city', 'area', 'purpose', 'propertyType', 'minPrice', 'maxPrice', 'minArea', 'maxArea', 'areaUnit', 'bedrooms',
] as const;
export const ALERT_FREQUENCIES = ['instant', 'daily', 'weekly', 'off'] as const;
export type AlertFrequency = (typeof ALERT_FREQUENCIES)[number];
type SearchFilter = (typeof SEARCH_FILTERS)[number];
export type SavedSearchFilters = Partial<Record<SearchFilter, string>>;

export interface SavedSearchInput {
  name: string;
  filters: SavedSearchFilters;
  frequency: AlertFrequency;
}

export interface SavedSearch extends SavedSearchInput {
  id: string;
  alertsEnabled: boolean;
  matchCount: number;
  createdAt?: string;
  lastAlertAt?: string | null;
}

export type SavedSearchPatch = Partial<SavedSearchInput> & { alertsEnabled?: boolean };
export type SavedSearchDraft = Omit<SavedSearchInput, 'frequency'> & { frequency: string; alertsEnabled: boolean };
export type SavedSearchErrors = Partial<Record<'name' | 'frequency' | SearchFilter, string>>;

const enumFilters = { purpose: PURPOSES, propertyType: PROPERTY_TYPES, areaUnit: ['Marla', 'Kanal', 'SqFt', 'SqYd'] } as const;

export function supportedSearchFilters(input: SavedSearchFilters): SavedSearchFilters {
  const filters: SavedSearchFilters = {};
  for (const key of SEARCH_FILTERS) {
    const value = input[key];
    if (typeof value === 'string' && value.trim()) filters[key] = value.trim();
  }
  return filters;
}

export function prepareSavedSearch(draft: SavedSearchDraft, original?: SavedSearch) {
  const name = draft.name.trim();
  const filters = supportedSearchFilters(draft.filters);
  const frequency = ALERT_FREQUENCIES.find((value) => value === draft.frequency);
  const errors: SavedSearchErrors = {};
  if (!name || name.length > 100) errors.name = 'Enter a name with 1 to 100 characters.';
  if (!frequency) errors.frequency = 'Choose a supported alert frequency.';
  for (const key of SEARCH_FILTERS) {
    if ((filters[key]?.length ?? 0) > 100) errors[key] = 'Use 100 characters or fewer.';
  }
  for (const [min, max] of [['minPrice', 'maxPrice'], ['minArea', 'maxArea']] as const) {
    for (const key of [min, max]) {
      if (filters[key] && !/^\d+(\.\d{1,2})?$/.test(filters[key])) errors[key] ??= 'Enter a non-negative number with up to two decimal places.';
    }
    if (!errors[min] && !errors[max] && filters[min] && filters[max] && Number(filters[min]) > Number(filters[max])) {
      errors[max] = 'Enter a maximum at least as large as the minimum.';
    }
  }
  if (filters.bedrooms && (!/^\d+$/.test(filters.bedrooms) || Number(filters.bedrooms) > 100)) {
    errors.bedrooms ??= 'Enter a whole number from 0 to 100.';
  }
  for (const field of ['purpose', 'propertyType', 'areaUnit'] as const) {
    const value = filters[field];
    if (value && !(enumFilters[field] as readonly string[]).includes(value)) errors[field] = 'Choose a supported option.';
  }
  if (!frequency || Object.keys(errors).length) return { errors };

  const create: SavedSearchInput = { name, filters, frequency };
  const patch: SavedSearchPatch = {};
  if (original) {
    if (name !== original.name) patch.name = name;
    if (SEARCH_FILTERS.some((key) => filters[key] !== original.filters[key])) patch.filters = filters;
    const enabled = frequency !== 'off' && draft.alertsEnabled;
    if (frequency !== original.frequency) patch.frequency = frequency;
    if (patch.frequency !== undefined || enabled !== original.alertsEnabled) patch.alertsEnabled = enabled;
  }
  return { errors, create, patch };
}

export function savedSearchHref(filters: SavedSearchFilters, sessionVersion: number): Href {
  return { pathname: '/buyer', params: { ...supportedSearchFilters(filters), view: 'search-matches', buyerSession: String(sessionVersion) } };
}
