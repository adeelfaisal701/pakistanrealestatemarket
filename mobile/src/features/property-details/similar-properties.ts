import { fetchPublicProperties } from '@/features/marketplace/api';
import type { MarketplaceProperty } from '@/types/marketplace';

const EXCLUDED_AVAILABILITY = new Set(['sold', 'rented', 'ended']);
export const SIMILAR_PROPERTIES_MAX_RESULTS = 4;
export const SIMILAR_PROPERTIES_REQUEST_LIMIT = 100;

export function similarPropertyScore(
  candidate: MarketplaceProperty,
  property: MarketplaceProperty,
): number {
  const localityMatch =
    candidate.location.area.trim().toLocaleLowerCase() ===
    property.location.area.trim().toLocaleLowerCase();
  const cityMatch =
    candidate.location.city.trim().toLocaleLowerCase() ===
    property.location.city.trim().toLocaleLowerCase();
  const areaRatio =
    Math.min(candidate.areaSize, property.areaSize) /
    Math.max(candidate.areaSize, property.areaSize, 1);
  const priceRatio =
    Math.min(candidate.price, property.price) /
    Math.max(candidate.price, property.price, 1);

  return (
    (localityMatch ? 100_000 : 0) +
    (candidate.propertyType === property.propertyType ? 10_000 : 0) +
    (candidate.purpose === property.purpose ? 1_000 : 0) +
    (cityMatch ? 100 : 0) +
    areaRatio * 50 +
    priceRatio * 25
  );
}

export function rankSimilarProperties(
  property: MarketplaceProperty,
  candidateGroups: readonly (readonly MarketplaceProperty[])[],
): MarketplaceProperty[] {
  const candidates = new Map<string, MarketplaceProperty>();
  for (const group of candidateGroups) {
    for (const candidate of group) {
      if (
        candidate.id !== property.id &&
        candidate.status === 'published' &&
        !EXCLUDED_AVAILABILITY.has(candidate.availabilityStatus ?? '')
      ) {
        candidates.set(candidate.id, candidate);
      }
    }
  }
  return [...candidates.values()]
    .sort((left, right) => similarPropertyScore(right, property) - similarPropertyScore(left, property))
    .slice(0, SIMILAR_PROPERTIES_MAX_RESULTS);
}

export function similarPropertiesQueryKey(property: MarketplaceProperty) {
  return [
    'property',
    property.id,
    'similar',
    property.location.city,
    property.location.area,
    property.propertyType,
    property.purpose,
    property.price,
    property.areaSize,
  ] as const;
}

export async function fetchSimilarProperties(
  property: MarketplaceProperty,
  fetcher: typeof fetchPublicProperties = fetchPublicProperties,
): Promise<MarketplaceProperty[]> {
  const filters = {
    city: property.location.city || undefined,
    limit: SIMILAR_PROPERTIES_REQUEST_LIMIT,
  };
  const responses = await Promise.allSettled([
    fetcher({ ...filters, area: property.location.area || undefined }),
    fetcher(filters),
  ]);
  const successful = responses.filter(
    (response): response is PromiseFulfilledResult<MarketplaceProperty[]> =>
      response.status === 'fulfilled',
  );
  if (successful.length === 0) {
    const failed = responses.find(
      (response): response is PromiseRejectedResult => response.status === 'rejected',
    );
    throw failed?.reason ?? new Error('Similar properties could not be loaded.');
  }
  return rankSimilarProperties(property, successful.map((response) => response.value));
}
