import { prepareSavedSearch, SEARCH_FILTERS, type SavedSearchFilters } from './saved-search';

/** Navigation is untrusted. Keep only criteria accepted by the existing draft validator. */
export function searchPrefill(input: Record<string, unknown>): SavedSearchFilters {
  const filters: SavedSearchFilters = {};
  for (const key of SEARCH_FILTERS) {
    const raw = input[key];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const value = raw.trim();
    const result = prepareSavedSearch({ name: 'Prefill', frequency: 'instant', alertsEnabled: true, filters: { [key]: value } });
    if (!result.errors[key]) filters[key] = value;
  }
  for (const [min, max] of [['minPrice', 'maxPrice'], ['minArea', 'maxArea']] as const) {
    if (filters[min] !== undefined && filters[max] !== undefined && Number(filters[min]) > Number(filters[max])) {
      delete filters[min];
      delete filters[max];
    }
  }
  return filters;
}
