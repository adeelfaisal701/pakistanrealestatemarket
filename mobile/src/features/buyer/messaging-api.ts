import { apiClient, unwrap, type ApiEnvelope } from '@/lib/api-client';
import { isUuidV4 } from '@/features/analytics/identifiers';
import { isMessagingId, messageContent, orderedMessages, validMessageCursor, type BuyerConversation, type BuyerMessage, type BuyerMessagePage } from './messaging';

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === 'string' ? value : undefined;
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : undefined;

function conversation(value: unknown): BuyerConversation {
  const item = record(value);
  if (!isMessagingId(item.id)) throw new Error('Invalid conversation response.');
  const property = record(item.property);
  const location = record(property.location);
  return {
    id: item.id.toLowerCase(),
    propertyId: isMessagingId(item.propertyId) ? item.propertyId.toLowerCase() : undefined,
    status: item.status === 'active' || item.status === 'closed' ? item.status : undefined,
    latestMessagePreview: text(item.latestMessagePreview),
    latestMessageSender: item.latestMessageSender === 'agent' || item.latestMessageSender === 'buyer' || item.latestMessageSender === 'visitor' ? item.latestMessageSender : null,
    lastMessageAt: date(item.lastMessageAt), createdAt: date(item.createdAt),
    unreadMessages: typeof item.unreadMessages === 'number' && Number.isSafeInteger(item.unreadMessages) && item.unreadMessages >= 0 ? item.unreadMessages : undefined,
    property: isMessagingId(property.id) && typeof property.title === 'string' ? {
      id: property.id.toLowerCase(), title: property.title,
      images: Array.isArray(property.images) ? property.images.filter((image): image is string => typeof image === 'string') : undefined,
      location: { area: text(location.area), city: text(location.city) },
      price: typeof property.price === 'number' && Number.isFinite(property.price) ? property.price : undefined,
      availability: text(property.availability),
    } : undefined,
  };
}

function message(value: unknown, conversationId: string): BuyerMessage {
  const item = record(value);
  if (!isMessagingId(item.id) || !isMessagingId(item.conversationId) || item.conversationId.toLowerCase() !== conversationId
    || !['buyer', 'agent', 'visitor'].includes(String(item.senderType)) || typeof item.content !== 'string' || !date(item.createdAt)
    || (item.readAt != null && !date(item.readAt)) || item.deliveryStatus !== 'sent') throw new Error('Invalid message response.');
  return { id: item.id.toLowerCase(), conversationId, senderType: item.senderType as BuyerMessage['senderType'], content: item.content,
    createdAt: item.createdAt as string, readAt: date(item.readAt) ?? null, deliveryStatus: 'sent' };
}

function path(id: string) {
  if (!isMessagingId(id)) throw new Error('Invalid conversation link.');
  return `/buyer/conversations/${encodeURIComponent(id.toLowerCase())}`;
}

export async function getBuyerInquiries(signal: AbortSignal): Promise<BuyerConversation[]> {
  const data = await unwrap(apiClient.get<ApiEnvelope<unknown>>('/buyer/inquiries', { signal }));
  if (!Array.isArray(data)) throw new Error('Invalid inbox response.');
  return data.map(conversation);
}

export async function getBuyerConversation(id: string, signal: AbortSignal): Promise<BuyerConversation> {
  const data = conversation(await unwrap(apiClient.get<ApiEnvelope<unknown>>(path(id), { signal })));
  if (data.id !== id.toLowerCase()) throw new Error('Invalid conversation response.');
  return data;
}

export async function getBuyerMessages(id: string, signal: AbortSignal, before?: string): Promise<BuyerMessagePage> {
  if (before !== undefined && !validMessageCursor(before)) throw new Error('Invalid message cursor.');
  const data = record(await unwrap(apiClient.get<ApiEnvelope<unknown>>(`${path(id)}/messages`, { signal, params: { limit: 30, ...(before ? { before } : {}) } })));
  if (!Array.isArray(data.messages) || typeof data.hasMore !== 'boolean' || (data.nextBefore !== null && !validMessageCursor(data.nextBefore))
    || (data.hasMore && !data.nextBefore)) throw new Error('Invalid message page.');
  return { messages: orderedMessages(data.messages.map((value) => message(value, id.toLowerCase()))), hasMore: data.hasMore, nextBefore: data.nextBefore as string | null };
}

export async function sendBuyerMessage(id: string, input: { content: string; idempotencyKey: string }, signal: AbortSignal): Promise<BuyerMessage> {
  const validated = messageContent(input.content);
  if (validated.error || !isUuidV4(input.idempotencyKey)) throw new Error('Invalid message.');
  return message(await unwrap(apiClient.post<ApiEnvelope<unknown>>(`${path(id)}/messages`, {
    content: validated.content, idempotencyKey: input.idempotencyKey,
  }, { signal })), id.toLowerCase());
}
