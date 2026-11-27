import { apiClient, type ApiEnvelope } from '@/lib/api-client';
import { getAnalyticsVisitorId } from '@/features/analytics/visitor';
import { isUuidV4 } from '@/features/analytics/identifiers';
import { isMongoObjectId } from '@/features/property-details/presentation';

export type PublicPropertyEvent = 'view' | 'call-click' | 'whatsapp-click';

export interface PropertyEventResult {
  tracked: boolean;
  duplicate?: boolean;
  viewsCount?: number;
}

function normalizeEventResult(value: unknown): PropertyEventResult {
  if (!value || typeof value !== 'object') return { tracked: false };
  const result = value as Partial<PropertyEventResult>;
  const viewsCount = typeof result.viewsCount === 'number' && Number.isSafeInteger(result.viewsCount) && result.viewsCount >= 0
    ? result.viewsCount
    : undefined;
  return {
    tracked: result.tracked === true,
    ...(result.duplicate === true ? { duplicate: true } : {}),
    ...(viewsCount !== undefined ? { viewsCount } : {}),
  };
}

export async function recordPropertyEvent(
  id: string,
  event: PublicPropertyEvent,
  viewId?: string,
): Promise<PropertyEventResult> {
  const propertyId = id.trim().toLowerCase();
  if (!isMongoObjectId(propertyId)) throw new Error('This property analytics link is invalid.');
  if (event === 'view' && !isUuidV4(viewId)) throw new Error('This property view identifier is invalid.');

  const visitorId = await getAnalyticsVisitorId();
  const response = await apiClient.post<ApiEnvelope<PropertyEventResult>>(
    `/properties/${encodeURIComponent(propertyId)}/${event}`,
    {
      visitorId,
      ...(event === 'view' ? { viewId } : {}),
    },
  );
  return normalizeEventResult(response.data.data);
}
