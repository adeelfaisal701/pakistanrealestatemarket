import { apiClient, unwrap, type ApiEnvelope } from '@/lib/api-client';
import { isMessagingId } from './messaging';
import { BUYER_NOTIFICATION_TYPES, type BuyerNotification, type BuyerNotificationFeed } from './notifications';

export const BUYER_NOTIFICATIONS_LIMIT = 100;
const endpoint = '/buyer/notifications';
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value : undefined;
const date = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value)) ? value : undefined;
const id = (value: unknown) => isMessagingId(value) ? value.toLowerCase() : undefined;
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

function normalizeNotification(value: unknown): BuyerNotification | undefined {
  const item = record(value);
  const notificationId = id(item.id);
  if (!notificationId) return undefined;
  return { id: notificationId,
    type: (BUYER_NOTIFICATION_TYPES as readonly unknown[]).includes(item.type) ? item.type as BuyerNotification['type'] : undefined,
    title: text(item.title), message: text(item.message), createdAt: date(item.createdAt),
    readAt: item.readAt === null ? null : date(item.readAt),
    propertyId: id(item.propertyId), ...(text(item.projectSlug) ? { projectSlug: text(item.projectSlug) } : {}),
    conversationId: id(item.conversationId), requirementId: id(item.requirementId), offerId: id(item.offerId) };
}
export async function getBuyerNotifications(signal: AbortSignal): Promise<BuyerNotificationFeed> {
  const data = record(await unwrap(apiClient.get<ApiEnvelope<unknown>>(endpoint, { params: { limit: BUYER_NOTIFICATIONS_LIMIT }, signal })));
  if (!Array.isArray(data.items) || !count(data.total) || !count(data.unreadCount) || data.unreadCount > data.total) throw new Error('Invalid buyer notification feed.');
  const items: BuyerNotification[] = [], seen = new Set<string>();
  let omittedItems = 0;
  for (const value of data.items) {
    const item = normalizeNotification(value);
    if (!item) { omittedItems++; continue; }
    if (seen.has(item.id)) continue;
    seen.add(item.id); items.push(item);
  }
  if (items.length > data.total) throw new Error('Invalid buyer notification feed.');
  return { items, total: data.total, unreadCount: data.unreadCount, omittedItems };
}
export async function markBuyerNotificationRead(notificationId: string, signal: AbortSignal): Promise<{ id: string; readAt: string }> {
  if (!isMessagingId(notificationId)) throw new Error('Invalid notification ID.');
  const result = record(await unwrap(apiClient.patch<ApiEnvelope<unknown>>(`${endpoint}/${encodeURIComponent(notificationId.toLowerCase())}/read`, undefined, { signal })));
  const readAt = date(result.readAt);
  if (id(result.id) !== notificationId.toLowerCase() || !readAt) throw new Error('Notification read state was not confirmed.');
  return { id: notificationId.toLowerCase(), readAt };
}
export async function markAllBuyerNotificationsRead(signal: AbortSignal): Promise<{ updated: number }> {
  const result = record(await unwrap(apiClient.post<ApiEnvelope<unknown>>(`${endpoint}/read-all`, undefined, { signal })));
  if (!count(result.updated)) throw new Error('Notification read state was not confirmed.');
  return { updated: result.updated };
}
