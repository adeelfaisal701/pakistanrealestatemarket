import type { ApiEnvelope } from '@/lib/api-client';
import { publicInteractionClient } from '@/features/public-interactions/client';
import {
  isConversationObjectId,
  isMessageCursor,
  isValidVisitorExpiry,
  isVisitorSessionToken,
  mergeVisitorMessages,
} from '@/features/property-conversations/validation';
import type {
  VisitorConversation,
  VisitorConversationAgent,
  VisitorConversationIdentity,
  VisitorConversationProperty,
  VisitorConversationStatus,
  VisitorMessage,
  VisitorMessagesPage,
  VisitorMessageSender,
  VisitorSession,
} from '@/features/property-conversations/types';

function recordFrom(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' ? value as Record<string, unknown> : undefined;
}

function optionalDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || Number.isNaN(new Date(value).getTime())) return undefined;
  return value;
}

function countFrom(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function normalizeProperty(value: unknown): VisitorConversationProperty | undefined {
  const property = recordFrom(value);
  const location = recordFrom(property?.location);
  if (
    !property ||
    !isConversationObjectId(property.id) ||
    typeof property.title !== 'string' ||
    typeof property.availability !== 'string'
  ) return undefined;
  return {
    id: property.id.toLowerCase(),
    title: property.title,
    images: Array.isArray(property.images)
      ? property.images.filter((image): image is string => typeof image === 'string')
      : [],
    location: {
      area: typeof location?.area === 'string' ? location.area : '',
      city: typeof location?.city === 'string' ? location.city : '',
    },
    availability: property.availability,
    ...(typeof property.price === 'number' && Number.isFinite(property.price) ? { price: property.price } : {}),
    ...(typeof property.purpose === 'string' ? { purpose: property.purpose } : {}),
    ...(typeof property.propertyType === 'string' ? { propertyType: property.propertyType } : {}),
    ...(typeof property.areaSize === 'number' && Number.isFinite(property.areaSize) ? { areaSize: property.areaSize } : {}),
    ...(typeof property.areaUnit === 'string' ? { areaUnit: property.areaUnit } : {}),
  };
}

function normalizeAgent(value: unknown): VisitorConversationAgent | undefined {
  const agent = recordFrom(value);
  if (!agent) return undefined;
  return {
    ...(typeof agent.name === 'string' ? { name: agent.name } : {}),
    ...(typeof agent.agencyName === 'string' ? { agencyName: agent.agencyName } : {}),
    ...(typeof agent.city === 'string' ? { city: agent.city } : {}),
    ...(typeof agent.avatarUrl === 'string' ? { avatarUrl: agent.avatarUrl } : {}),
    ...(typeof agent.isVerified === 'boolean' ? { isVerified: agent.isVerified } : {}),
  };
}

function normalizeSender(value: unknown): VisitorMessageSender | null {
  return value === 'visitor' || value === 'buyer' || value === 'agent' ? value : null;
}

function normalizeConversation(value: unknown): VisitorConversation {
  const conversation = recordFrom(value);
  const status = conversation?.status as VisitorConversationStatus | undefined;
  if (
    !conversation ||
    !isConversationObjectId(conversation.id) ||
    !isConversationObjectId(conversation.propertyId) ||
    typeof conversation.visitorName !== 'string' ||
    (status !== 'active' && status !== 'closed')
  ) throw new Error('The visitor conversation response is invalid.');
  const sender = normalizeSender(conversation.latestMessageSender);
  if (conversation.latestMessageSender != null && !sender) {
    throw new Error('The visitor conversation response is invalid.');
  }
  return {
    id: conversation.id.toLowerCase(),
    propertyId: conversation.propertyId.toLowerCase(),
    visitorName: conversation.visitorName,
    status,
    latestMessagePreview: typeof conversation.latestMessagePreview === 'string' ? conversation.latestMessagePreview : '',
    latestMessageSender: sender,
    unreadForAgent: countFrom(conversation.unreadForAgent),
    unreadForVisitor: countFrom(conversation.unreadForVisitor),
    ...(optionalDate(conversation.lastMessageAt) ? { lastMessageAt: optionalDate(conversation.lastMessageAt) } : {}),
    ...(optionalDate(conversation.createdAt) ? { createdAt: optionalDate(conversation.createdAt) } : {}),
    ...(normalizeProperty(conversation.property) ? { property: normalizeProperty(conversation.property) } : {}),
    ...(normalizeAgent(conversation.agent) ? { agent: normalizeAgent(conversation.agent) } : {}),
  };
}

function normalizeMessage(value: unknown): VisitorMessage | undefined {
  const message = recordFrom(value);
  const senderType = normalizeSender(message?.senderType);
  const createdAt = optionalDate(message?.createdAt);
  if (
    !message ||
    !isConversationObjectId(message.id) ||
    !isConversationObjectId(message.conversationId) ||
    !senderType ||
    typeof message.content !== 'string' ||
    !createdAt
  ) return undefined;
  const readAt = message.readAt === null || message.readAt === undefined
    ? null
    : optionalDate(message.readAt);
  if (readAt === undefined) return undefined;
  return {
    id: message.id.toLowerCase(),
    conversationId: message.conversationId.toLowerCase(),
    senderType,
    content: message.content,
    createdAt,
    readAt,
    deliveryStatus: 'sent',
  };
}

function normalizeMessagesPage(value: unknown): VisitorMessagesPage {
  const page = recordFrom(value);
  if (!page || !Array.isArray(page.messages) || typeof page.hasMore !== 'boolean') {
    throw new Error('The visitor message response is invalid.');
  }
  const messages = page.messages.map(normalizeMessage);
  if (messages.some((message) => message === undefined)) {
    throw new Error('The visitor message response is invalid.');
  }
  const nextBefore = page.nextBefore === null || page.nextBefore === undefined
    ? null
    : isMessageCursor(page.nextBefore) ? page.nextBefore : undefined;
  if (nextBefore === undefined || (page.hasMore && !nextBefore)) {
    throw new Error('The visitor message response is invalid.');
  }
  return {
    messages: mergeVisitorMessages([], messages as VisitorMessage[]),
    hasMore: page.hasMore,
    nextBefore,
  };
}

function visitorHeaders(token: string) {
  if (!isVisitorSessionToken(token)) throw new Error('The visitor chat session is invalid or expired.');
  return { headers: { 'X-Visitor-Session': token } };
}

function propertyPathId(propertyId: string): string {
  if (!isConversationObjectId(propertyId)) throw new Error('This property chat link is invalid.');
  return encodeURIComponent(propertyId.toLowerCase());
}

function conversationPathId(conversationId: string): string {
  if (!isConversationObjectId(conversationId)) throw new Error('This visitor conversation link is invalid.');
  return encodeURIComponent(conversationId.toLowerCase());
}

export async function fetchCurrentPropertyAvailability(propertyId: string): Promise<string | undefined> {
  const response = await publicInteractionClient.get<ApiEnvelope<{ availabilityStatus?: unknown }>>(
    `/properties/${propertyPathId(propertyId)}`,
  );
  const availability = recordFrom(response.data.data)?.availabilityStatus;
  return typeof availability === 'string' ? availability : undefined;
}

export async function createVisitorSession(propertyId: string): Promise<VisitorSession> {
  const normalizedPropertyId = propertyPathId(propertyId);
  const response = await publicInteractionClient.post<ApiEnvelope<VisitorSession>>(
    '/messages/visitor-session',
    { propertyId: normalizedPropertyId },
  );
  const session = recordFrom(response.data.data);
  if (!session || !isVisitorSessionToken(session.visitorSessionToken) || !isValidVisitorExpiry(session.expiresAt)) {
    throw new Error('The server returned an invalid visitor session.');
  }
  return {
    visitorSessionToken: session.visitorSessionToken,
    expiresAt: session.expiresAt,
  };
}

export async function startVisitorConversation(
  propertyId: string,
  token: string,
  identity: VisitorConversationIdentity,
): Promise<VisitorConversation> {
  const response = await publicInteractionClient.post<ApiEnvelope<VisitorConversation>>(
    `/messages/properties/${propertyPathId(propertyId)}/conversation`,
    identity,
    visitorHeaders(token),
  );
  return normalizeConversation(response.data.data);
}

export async function fetchVisitorConversation(
  conversationId: string,
  token: string,
): Promise<VisitorConversation> {
  const response = await publicInteractionClient.get<ApiEnvelope<VisitorConversation>>(
    `/messages/visitor/conversations/${conversationPathId(conversationId)}`,
    visitorHeaders(token),
  );
  return normalizeConversation(response.data.data);
}

export async function fetchVisitorMessages(
  conversationId: string,
  token: string,
  options: { limit?: number; before?: string } = {},
): Promise<VisitorMessagesPage> {
  const limit = options.limit ?? 30;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new Error('The visitor message page size is invalid.');
  }
  if (options.before !== undefined && !isMessageCursor(options.before)) {
    throw new Error('The visitor message cursor is invalid.');
  }
  const response = await publicInteractionClient.get<ApiEnvelope<VisitorMessagesPage>>(
    `/messages/visitor/conversations/${conversationPathId(conversationId)}/messages`,
    {
      ...visitorHeaders(token),
      params: { limit, ...(options.before ? { before: options.before } : {}) },
    },
  );
  return normalizeMessagesPage(response.data.data);
}

export async function sendVisitorMessage(
  conversationId: string,
  token: string,
  input: { content: string; idempotencyKey: string },
): Promise<VisitorMessage> {
  const response = await publicInteractionClient.post<ApiEnvelope<VisitorMessage>>(
    `/messages/visitor/conversations/${conversationPathId(conversationId)}/messages`,
    input,
    visitorHeaders(token),
  );
  const message = normalizeMessage(response.data.data);
  if (!message) throw new Error('The sent visitor message response is invalid.');
  return message;
}
