import { apiClient, unwrap, type ApiEnvelope } from '@/lib/api-client';
import type { PropertyPurpose, PropertyType } from '@/types';

const overviewFields = ['savedProperties', 'activeSavedSearches', 'totalInquiries', 'unreadMessages', 'receivedOffers', 'newMatches'] as const;
export type BuyerOverview = Record<(typeof overviewFields)[number], number>;

export interface BuyerNotificationPreferences {
  inApp: boolean;
  email: boolean;
}

interface BuyerPreferences {
  preferredCity: string;
  preferredLocations: string[];
  budgetMin: number | null;
  budgetMax: number | null;
  propertyTypes: PropertyType[];
  purposes: PropertyPurpose[];
  notifications: BuyerNotificationPreferences;
}

export interface BuyerProfile {
  name: string;
  email: string;
  phone: string | null;
  preferences?: Partial<BuyerPreferences>;
}

export interface BuyerProfilePatch {
  name?: string;
  email?: string;
  phone?: string;
  preferences?: Partial<Omit<BuyerPreferences, 'budgetMin' | 'budgetMax' | 'notifications'>> & {
    budgetMin?: number;
    budgetMax?: number;
  };
}

export async function getBuyerOverview(signal: AbortSignal) {
  const overview = await unwrap(apiClient.get<ApiEnvelope<BuyerOverview>>('/buyer/overview', { signal }));
  if (!overview || !overviewFields.every((field) => Number.isSafeInteger(overview[field]) && overview[field] >= 0)) {
    throw new Error('The buyer overview response was incomplete. Please try again.');
  }
  return overview;
}

export function getBuyerProfile(signal: AbortSignal) {
  return unwrap(apiClient.get<ApiEnvelope<BuyerProfile>>('/buyer/profile', { signal }));
}

export function updateBuyerProfile(patch: BuyerProfilePatch, signal: AbortSignal) {
  return unwrap(apiClient.patch<ApiEnvelope<BuyerProfile>>('/buyer/profile', patch, { signal }));
}

const notificationsPath = '/buyer/preferences/notifications';

export function getBuyerNotificationPreferences(signal: AbortSignal) {
  return unwrap(apiClient.get<ApiEnvelope<BuyerNotificationPreferences>>(notificationsPath, { signal }));
}

export function updateBuyerNotificationPreferences(patch: Partial<BuyerNotificationPreferences>, signal: AbortSignal) {
  return unwrap(apiClient.patch<ApiEnvelope<BuyerNotificationPreferences>>(notificationsPath, patch, { signal }));
}
