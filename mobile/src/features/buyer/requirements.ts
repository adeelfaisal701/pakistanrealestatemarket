import { isAxiosError } from 'axios';
import type { AreaUnit, PropertyType } from '@/types';
import { PROPERTY_TYPES } from './profile-form';

export const REQUIREMENT_STATUSES = ['draft', 'published', 'paused', 'closed', 'suspended'] as const;
export const OFFER_STATUSES = ['pending', 'accepted', 'rejected'] as const;
export const REQUIREMENT_UNITS = ['Marla', 'Kanal', 'SqFt', 'SqYd'] as const;
export type RequirementStatus = (typeof REQUIREMENT_STATUSES)[number];
export type OfferStatus = (typeof OFFER_STATUSES)[number];
export type RequirementAction = 'publish' | 'pause' | 'close' | 'delete';

export interface ReceivedOffer {
  id: string;
  requirementId: string;
  status: OfferStatus;
  message: string;
  createdAt?: string;
  respondedAt?: string;
  conversationId?: string;
  agent?: { name?: string; agencyName?: string; isVerified?: boolean; verificationStatus?: string };
  property?: {
    id: string; title?: string; description?: string; price?: number; purpose?: string; propertyType?: string;
    areaSize?: number; areaUnit?: AreaUnit; location?: { city?: string; area?: string }; images: string[];
    bedrooms?: number; bathrooms?: number; inventoryStatus?: string;
  };
}

export interface RequirementInput {
  title: string;
  description: string;
  purpose: 'buy' | 'rent';
  propertyType: PropertyType;
  location: { city: string; area: string };
  minBudget?: number;
  maxBudget?: number;
  minArea?: number;
  maxArea?: number;
  bedrooms?: number;
  bathrooms?: number;
  areaUnit?: AreaUnit;
}
export type RequirementPatch = Omit<RequirementInput, 'minBudget' | 'maxBudget' | 'minArea' | 'maxArea' | 'bedrooms' | 'bathrooms' | 'areaUnit'> & {
  minBudget: number | null; maxBudget: number | null; minArea: number | null; maxArea: number | null;
  bedrooms: number | null; bathrooms: number | null; areaUnit: AreaUnit | null;
};
export interface BuyerRequirement extends RequirementInput {
  id: string;
  status: RequirementStatus;
  offers?: ReceivedOffer[];
  offerCount?: number;
  createdAt?: string;
  updatedAt?: string;
  moderationReason?: string;
}
export const NUMBER_CRITERIA = ['minBudget', 'maxBudget', 'minArea', 'maxArea', 'bedrooms', 'bathrooms'] as const;
export type RequirementDraft = Record<'title' | 'description' | 'purpose' | 'propertyType' | 'city' | 'area' | 'areaUnit' | (typeof NUMBER_CRITERIA)[number], string>;
export type RequirementErrors = Partial<Record<keyof RequirementDraft, string>>;

export function requirementDraft(item?: BuyerRequirement): RequirementDraft {
  return {
    title: item?.title ?? '', description: item?.description ?? '', purpose: item?.purpose ?? 'buy', propertyType: item?.propertyType ?? 'House',
    city: item?.location.city ?? 'Lahore', area: item?.location.area ?? '', areaUnit: item?.areaUnit ?? 'Marla',
    minBudget: item?.minBudget?.toString() ?? '', maxBudget: item?.maxBudget?.toString() ?? '',
    minArea: item?.minArea?.toString() ?? '', maxArea: item?.maxArea?.toString() ?? '',
    bedrooms: item?.bedrooms?.toString() ?? '', bathrooms: item?.bathrooms?.toString() ?? '',
  };
}

export function prepareRequirement(draft: RequirementDraft) {
  const errors: RequirementErrors = {};
  const title = draft.title.trim(), description = draft.description.trim(), city = draft.city.trim(), area = draft.area.trim();
  if (!title || title.length > 120) errors.title = 'Enter a title with 1 to 120 characters.';
  if (!description || description.length > 2000) errors.description = 'Enter details with 1 to 2,000 characters.';
  if (!city || city.length > 100 || city.toLowerCase() !== 'lahore') errors.city = 'Requirements currently support Lahore only.';
  if (!area || area.length > 100 || !area.toLowerCase().includes('bahria town')) errors.area = 'Enter a Bahria Town locality, up to 100 characters.';
  if (draft.purpose !== 'buy' && draft.purpose !== 'rent') errors.purpose = 'Choose Buy or Rent.';
  if (!(PROPERTY_TYPES as readonly string[]).includes(draft.propertyType)) errors.propertyType = 'Choose a supported property type.';
  const numeric: Partial<Record<(typeof NUMBER_CRITERIA)[number], number>> = {};
  for (const field of NUMBER_CRITERIA) {
    const raw = draft[field].trim();
    if (!raw) continue;
    const value = Number(raw);
    const integer = field === 'bedrooms' || field === 'bathrooms';
    const max = integer ? 50 : field.endsWith('Budget') ? 100000000000 : 1000000;
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) || !Number.isFinite(value) || value < 0 || value > max || (integer && !Number.isInteger(value))) {
      errors[field] = integer ? 'Enter a whole number from 0 to 50.' : `Enter a number from 0 to ${max.toLocaleString('en-PK')}.`;
    } else numeric[field] = value;
  }
  for (const [min, max] of [['minBudget', 'maxBudget'], ['minArea', 'maxArea']] as const) {
    if (numeric[min] !== undefined && numeric[max] !== undefined && numeric[min]! > numeric[max]!) errors[max] = 'The maximum must be at least the minimum.';
  }
  const hasArea = numeric.minArea !== undefined || numeric.maxArea !== undefined;
  if (hasArea && !(REQUIREMENT_UNITS as readonly string[]).includes(draft.areaUnit)) errors.areaUnit = 'Choose an area unit.';
  if (Object.keys(errors).length) return { errors };
  const create: RequirementInput = { title, description, purpose: draft.purpose as 'buy' | 'rent', propertyType: draft.propertyType as PropertyType,
    location: { city, area }, ...numeric, ...(hasArea ? { areaUnit: draft.areaUnit as AreaUnit } : {}) };
  const patch: RequirementPatch = { ...create,
    minBudget: numeric.minBudget ?? null, maxBudget: numeric.maxBudget ?? null, minArea: numeric.minArea ?? null, maxArea: numeric.maxArea ?? null,
    bedrooms: numeric.bedrooms ?? null, bathrooms: numeric.bathrooms ?? null, areaUnit: create.areaUnit ?? null };
  return { errors, create, patch };
}

export function requirementActions(item: BuyerRequirement): RequirementAction[] {
  if (item.status === 'draft') return ['publish', 'close', ...((item.offerCount ?? item.offers?.length ?? 0) === 0 ? ['delete' as const] : [])];
  if (item.status === 'published') return ['pause', 'close'];
  if (item.status === 'paused') return ['publish', 'close'];
  return [];
}
export const canRespondToOffer = (item: BuyerRequirement, offer: ReceivedOffer) => item.status === 'published' && offer.status === 'pending' && offer.requirementId === item.id;
export class RequirementStateChanged extends Error {
  constructor() { super('This requirement or offer has changed. Refresh and review its current status before trying again.'); }
}
export function receivedOffers(items: readonly BuyerRequirement[]) {
  const unique = new Map<string, { requirement: BuyerRequirement; offer: ReceivedOffer }>();
  for (const requirement of items) for (const offer of requirement.offers ?? []) {
    if (offer.requirementId === requirement.id && !unique.has(offer.id)) unique.set(offer.id, { requirement, offer });
  }
  return [...unique.values()];
}

export function requirementError(error: unknown): string {
  if (error instanceof RequirementStateChanged) return error.message;
  if (isAxiosError(error)) {
    switch (error.response?.status) {
      case 409: return 'This requirement or offer has changed. Refresh and review its current status before trying again.';
      case 403: case 404: return 'This requirement, offer, or property is unavailable or no longer accessible.';
      case 400: return 'The server could not accept these values. Review the criteria and try again.';
      case 401: return 'Your session could not be verified. Please try again or sign in again.';
      case 429: return 'Please wait before trying again.';
      default: return error.response ? 'Unable to complete this request. Please try again.' : 'Unable to reach the server. Check your connection and try again.';
    }
  }
  return 'Unable to complete this request. Please try again.';
}
