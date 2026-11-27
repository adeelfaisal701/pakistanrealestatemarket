import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createUuidV4 } from '@/features/analytics/identifiers';
import { recordPropertyEvent } from '@/features/property-details/analytics';
import { claimPropertyView, createPropertyViewVisit, type PropertyViewVisit } from '@/features/property-details/contact-actions';
import { isMongoObjectId, propertyQueryKey } from '@/features/property-details/presentation';
import type { MarketplaceProperty } from '@/types/marketplace';

export function usePropertyViewAnalytics(propertyId: string, property: MarketplaceProperty | undefined): void {
  const queryClient = useQueryClient();
  const visitRef = useRef<PropertyViewVisit | null>(null);

  useEffect(() => {
    if (!isMongoObjectId(propertyId)) {
      visitRef.current = null;
      return;
    }
    if (visitRef.current?.propertyId !== propertyId) {
      visitRef.current = createPropertyViewVisit(propertyId, createUuidV4());
    }
    if (!property || property.id !== propertyId || !visitRef.current) return;
    const viewId = claimPropertyView(visitRef.current, propertyId);
    if (!viewId) return;

    void recordPropertyEvent(propertyId, 'view', viewId)
      .then(({ viewsCount }) => {
        if (viewsCount === undefined) return;
        queryClient.setQueryData<MarketplaceProperty>(propertyQueryKey(propertyId), (current) => (
          current?.id === propertyId ? { ...current, viewsCount } : current
        ));
      })
      .catch(() => undefined);
  }, [property, propertyId, queryClient]);
}
