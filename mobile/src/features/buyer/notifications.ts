import { isAxiosError } from 'axios';
import type { Href } from 'expo-router';
import { isMessagingId } from './messaging';
import { buyerConversationHref, buyerRequirementHref } from './routes';
import { projectHref, propertyHref } from '@/features/marketplace/routes';

export const BUYER_NOTIFICATION_TYPES = ['saved_search_match', 'property_published', 'project_published', 'price_changed', 'availability_changed', 'conversation_message', 'requirement_offer'] as const;
export type BuyerNotificationType = (typeof BUYER_NOTIFICATION_TYPES)[number];
export const NOTIFICATION_LABELS: Record<BuyerNotificationType, string> = {
  saved_search_match: 'Saved search match', property_published: 'Property published', price_changed: 'Price changed',
  availability_changed: 'Availability changed', conversation_message: 'Agent message', requirement_offer: 'Requirement offer',
  project_published: 'Project published',
};
export interface BuyerNotification {
  id: string;
  type?: BuyerNotificationType;
  title?: string;
  message?: string;
  createdAt?: string;
  // undefined means absent or malformed, never an inferred unread state.
  readAt?: string | null;
  propertyId?: string;
  projectSlug?: string;
  conversationId?: string;
  requirementId?: string;
  offerId?: string;
}
export interface BuyerNotificationFeed {
  items: BuyerNotification[];
  total: number;
  unreadCount: number;
  omittedItems: number;
}
export type NotificationDestination =
  | { kind: 'property'; propertyId: string }
  | { kind: 'project'; slug: string }
  | { kind: 'conversation'; conversationId: string }
  | { kind: 'requirement'; requirementId: string }
  | { kind: 'offer'; requirementId: string; offerId: string };

/** Use only verified type/reference combinations, never text, URLs or arbitrary metadata. */
export function notificationDestination(notification: BuyerNotification): NotificationDestination | undefined {
  switch (notification.type) {
    case 'saved_search_match': case 'property_published': case 'price_changed': case 'availability_changed':
      return isMessagingId(notification.propertyId) ? { kind: 'property', propertyId: notification.propertyId.toLowerCase() } : undefined;
    case 'project_published':
      return typeof notification.projectSlug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(notification.projectSlug) &&
        notification.projectSlug.length <= 160 ? { kind: 'project', slug: notification.projectSlug } : undefined;
    case 'conversation_message':
      return isMessagingId(notification.conversationId) ? { kind: 'conversation', conversationId: notification.conversationId.toLowerCase() } : undefined;
    case 'requirement_offer':
      if (!isMessagingId(notification.requirementId)) return undefined;
      return isMessagingId(notification.offerId)
        ? { kind: 'offer', requirementId: notification.requirementId.toLowerCase(), offerId: notification.offerId.toLowerCase() }
        : { kind: 'requirement', requirementId: notification.requirementId.toLowerCase() };
    default: return undefined;
  }
}
export function notificationHref(notification: BuyerNotification, sessionVersion: number): Href | undefined {
  const target = notificationDestination(notification);
  switch (target?.kind) {
    case 'property': return propertyHref(target.propertyId);
    case 'project': return projectHref(target.slug);
    case 'conversation': return buyerConversationHref(target.conversationId, sessionVersion);
    case 'requirement': return buyerRequirementHref('requirement', sessionVersion, target.requirementId);
    case 'offer': return buyerRequirementHref('offer', sessionVersion, target.requirementId, target.offerId);
    default: return undefined;
  }
}
export function notificationError(error: unknown): string {
  if (isAxiosError(error)) {
    switch (error.response?.status) {
      case 401: return 'Your session could not be verified. Please try again or sign in again.';
      case 403: case 404: return 'These notifications are unavailable or no longer accessible. Please refresh.';
      case 429: return 'Please wait before trying again.';
      default: return error.response ? 'Unable to update notifications. Please try again.' : 'Unable to reach the server. Check your connection and try again.';
    }
  }
  return 'Unable to update notifications. Please try again.';
}
