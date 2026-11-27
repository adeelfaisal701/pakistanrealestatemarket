import { isAxiosError } from 'axios';
import { isMongoObjectId } from '@/features/property-details/presentation';

export interface BuyerConversation {
  id: string;
  propertyId?: string;
  status?: 'active' | 'closed';
  latestMessagePreview?: string;
  latestMessageSender?: 'buyer' | 'agent' | 'visitor' | null;
  lastMessageAt?: string;
  createdAt?: string;
  unreadMessages?: number;
  property?: {
    id: string; title: string; images?: string[]; location?: { area?: string; city?: string };
    price?: number; availability?: string;
  };
}

export interface BuyerMessage {
  id: string;
  conversationId: string;
  senderType: 'buyer' | 'agent' | 'visitor';
  content: string;
  createdAt: string;
  readAt: string | null;
  deliveryStatus: 'sent';
}

export interface BuyerMessagePage {
  messages: BuyerMessage[];
  hasMore: boolean;
  nextBefore: string | null;
}

export function isMessagingId(value: unknown): value is string {
  return typeof value === 'string' && isMongoObjectId(value);
}

export function validMessageCursor(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z(?:\|[0-9a-f]{24})?$/i.test(value)
    && Number.isFinite(Date.parse(value.split('|')[0]));
}

export function messageContent(draft: string): { content: string; error?: never } | { error: string; content?: never } {
  const content = draft.trim();
  if (!content) return { error: 'Write a message before sending.' };
  if (content.length > 2000) return { error: 'Messages can contain up to 2,000 characters.' };
  return { content };
}

export function orderedMessages(messages: readonly BuyerMessage[]): BuyerMessage[] {
  return [...new Map(messages.map((message) => [message.id, message])).values()]
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
}

export function messagingTime(value?: string): string {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  return new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

export function messagingError(error: unknown): string {
  if (isAxiosError(error)) {
    switch (error.response?.status) {
      case 401: return 'Your session could not be verified. Please try again or sign in again.';
      case 403: case 404: return 'This conversation is unavailable or you no longer have access.';
      case 429: return 'Please wait before trying again.';
      default: return error.response ? 'Unable to complete this request. Please try again.' : 'Unable to reach the server. Check your connection and try again.';
    }
  }
  return 'Unable to complete this request. Please try again.';
}

export function messagingAccessLost(error: unknown): boolean {
  return isAxiosError(error) && (error.response?.status === 403 || error.response?.status === 404);
}

/** A supplied session marker must match; plain authenticated deep links use the current session. */
export function conversationRouteId(params: Record<string, unknown>, sessionVersion: number): string | undefined {
  if (params.buyerSession !== undefined && params.buyerSession !== String(sessionVersion)) return undefined;
  return isMessagingId(params.id) ? params.id.toLowerCase() : undefined;
}
