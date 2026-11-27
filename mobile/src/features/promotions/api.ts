import type { ApiEnvelope } from '@/lib/api-client';
import { getPromotionVisitorId } from '@/features/promotions/visitor';
import { publicPromotionClient } from '@/features/promotions/public-client';
import type {
  PromoEventType,
  PromoMedia,
  PromoPlacement,
  PromotionContext,
  PromotionServeResponse,
  ServedCampaign,
} from '@/features/promotions/types';

function mediaFrom(value: unknown): PromoMedia | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const media = value as Partial<PromoMedia>;
  if ((media.kind !== 'image' && media.kind !== 'video') || typeof media.url !== 'string') return undefined;
  return {
    kind: media.kind,
    url: media.url,
    ...(typeof media.posterUrl === 'string' ? { posterUrl: media.posterUrl } : {}),
    ...(typeof media.alt === 'string' ? { alt: media.alt } : {}),
  };
}

function campaignFrom(value: unknown): ServedCampaign | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const campaign = value as Partial<ServedCampaign>;
  if (
    typeof campaign.id !== 'string' ||
    !/^[a-f\d]{24}$/i.test(campaign.id) ||
    typeof campaign.title !== 'string' ||
    typeof campaign.companyName !== 'string' ||
    typeof campaign.destinationUrl !== 'string' ||
    !Array.isArray(campaign.media)
  ) {
    return undefined;
  }
  const media = campaign.media.map(mediaFrom).filter((item): item is PromoMedia => Boolean(item));
  if (!media.length) return undefined;
  return {
    id: campaign.id,
    title: campaign.title,
    companyName: campaign.companyName,
    logoUrl: typeof campaign.logoUrl === 'string' ? campaign.logoUrl : '',
    description: typeof campaign.description === 'string' ? campaign.description : '',
    ctaText: typeof campaign.ctaText === 'string' && campaign.ctaText.trim() ? campaign.ctaText : 'Learn more',
    destinationUrl: campaign.destinationUrl,
    media,
    videoMaxSeconds: typeof campaign.videoMaxSeconds === 'number' ? campaign.videoMaxSeconds : 0,
  };
}

export async function fetchPromotions(
  placement: PromoPlacement,
  context: PromotionContext = {},
): Promise<PromotionServeResponse> {
  const params: Record<string, string> = { placement, device: 'mobile' };
  if (context.city?.trim()) params.city = context.city.trim();
  if (context.propertyType) params.propertyType = context.propertyType;
  if (context.purpose) params.purpose = context.purpose;
  const response = await publicPromotionClient.get<ApiEnvelope<PromotionServeResponse>>('/promotions/serve', { params });
  const payload = response.data.data;
  if (!payload || typeof payload !== 'object' || payload.placement !== placement || !Array.isArray(payload.campaigns)) {
    throw new Error('The sponsored content response is invalid.');
  }
  return {
    placement,
    enabled: payload.enabled === true,
    campaigns: payload.campaigns.map(campaignFrom).filter((item): item is ServedCampaign => Boolean(item)),
    listingsInterval: typeof payload.listingsInterval === 'number' ? payload.listingsInterval : 6,
    listingsMaxPerPage: typeof payload.listingsMaxPerPage === 'number' ? payload.listingsMaxPerPage : 0,
  };
}

export async function trackPromotionEvent(
  campaignId: string,
  type: PromoEventType,
  placement: PromoPlacement,
): Promise<boolean> {
  try {
    const visitorId = await getPromotionVisitorId();
    await publicPromotionClient.post('/promotions/events', {
      campaignId,
      type,
      placement,
      device: 'mobile',
      visitorId,
    });
    return true;
  } catch {
    // Promotion analytics must never block content or navigation.
    return false;
  }
}
