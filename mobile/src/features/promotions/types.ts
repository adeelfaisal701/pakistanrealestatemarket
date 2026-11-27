export type PromoPlacement =
  | 'home_featured'
  | 'listings_inline'
  | 'property_detail_content'
  | 'property_detail_similar'
  | 'projects_section'
  | 'agencies_section';

export type PromoEventType = 'impression' | 'click' | 'video_view' | 'video_complete';

export interface PromoMedia {
  kind: 'image' | 'video';
  url: string;
  posterUrl?: string;
  alt?: string;
}

export interface ServedCampaign {
  id: string;
  title: string;
  companyName: string;
  logoUrl: string;
  description: string;
  ctaText: string;
  destinationUrl: string;
  media: PromoMedia[];
  videoMaxSeconds: number;
}

export interface PromotionServeResponse {
  placement: PromoPlacement;
  enabled: boolean;
  campaigns: ServedCampaign[];
  listingsInterval: number;
  listingsMaxPerPage: number;
}

export interface PromotionContext {
  city?: string;
  propertyType?: string;
  purpose?: string;
}
