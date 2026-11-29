import type { AreaUnit, PropertyPurpose, PropertyType } from "./index";

export interface PublicPropertyAgent {
  _id?: string;
  name?: string;
  phone?: string;
  agencyName?: string;
  avatarUrl?: string;
  isVerified?: boolean;
  city?: string;
}

export interface PropertyFeatureData {
  bedrooms?: number;
  bathrooms?: number;
  servantQuarter?: boolean;
  parkingSpaces?: number;
  furnished?: boolean;
  electricityMeter?: boolean;
  gasConnection?: boolean;
  waterSupply?: boolean;
  rooms?: Record<string, number>;
  outdoor?: Record<string, number>;
  interior?: string[];
  furnishing?: "Furnished" | "Semi-furnished" | "Unfurnished";
  community?: string[];
  nearby?: string[];
}

export type PromotionPackage = "featured" | "prime" | "elite";
export const promotionPackageLabels: Record<PromotionPackage, string> = { featured: "Featured", prime: "Prime", elite: "Elite" };

export interface MarketplaceProperty {
  id: string;
  title: string;
  description: string;
  purpose: PropertyPurpose;
  propertyType: PropertyType;
  price: number;
  areaSize: number;
  areaUnit: AreaUnit;
  location: {
    city: string;
    area: string;
  };
  features?: PropertyFeatureData;
  images: string[];
  agent?: PublicPropertyAgent;
  status: string;
  availabilityStatus?: string;
  isFeatured?: boolean;
  activePromotionPackage?: PromotionPackage | null;
  viewsCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface PublicPropertyRecord extends Omit<MarketplaceProperty, "id" | "agent"> {
  _id: string;
  agentId?: string | (PublicPropertyAgent & { _id?: string });
}

export function normalizePublicProperty(
  property: PublicPropertyRecord,
): MarketplaceProperty {
  const sourceAgent = property.agentId && typeof property.agentId === "object"
    ? property.agentId
    : undefined;
  const agent = sourceAgent ? {
    ...(typeof sourceAgent._id === 'string' ? { _id: sourceAgent._id } : {}),
    ...(typeof sourceAgent.name === 'string' ? { name: sourceAgent.name } : {}),
    ...(typeof sourceAgent.phone === 'string' ? { phone: sourceAgent.phone } : {}),
    ...(typeof sourceAgent.agencyName === 'string' ? { agencyName: sourceAgent.agencyName } : {}),
    ...(typeof sourceAgent.avatarUrl === 'string' ? { avatarUrl: sourceAgent.avatarUrl } : {}),
    ...(typeof sourceAgent.isVerified === 'boolean' ? { isVerified: sourceAgent.isVerified } : {}),
    ...(typeof sourceAgent.city === 'string' ? { city: sourceAgent.city } : {}),
  } : undefined;

  const promotion = property.activePromotionPackage;
  return {
    id: String(property._id),
    title: property.title,
    description: property.description,
    purpose: property.purpose,
    propertyType: property.propertyType,
    price: property.price,
    areaSize: property.areaSize,
    areaUnit: property.areaUnit,
    location: {
      city: property.location?.city ?? '',
      area: property.location?.area ?? '',
    },
    features: property.features,
    images: Array.isArray(property.images) ? property.images.filter((image): image is string => typeof image === 'string') : [],
    agent,
    status: property.status,
    availabilityStatus: property.availabilityStatus,
    isFeatured: property.isFeatured,
    ...(promotion === "featured" || promotion === "prime" || promotion === "elite" ? { activePromotionPackage: promotion } : {}),
    viewsCount: property.viewsCount,
    createdAt: property.createdAt,
    updatedAt: property.updatedAt,
  };
}
