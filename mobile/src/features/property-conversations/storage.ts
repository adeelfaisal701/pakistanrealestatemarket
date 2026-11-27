import * as SecureStore from 'expo-secure-store';
import type { StoredVisitorConversation, VisitorSession } from '@/features/property-conversations/types';
import {
  isConversationObjectId,
  isValidVisitorExpiry,
  isVisitorSessionToken,
} from '@/features/property-conversations/validation';

const STORAGE_PREFIX = 'visitor_chat_v1.';

export class VisitorConversationStorageError extends Error {
  constructor() {
    super('Unable to access secure visitor chat storage. Please try again.');
    this.name = 'VisitorConversationStorageError';
  }
}

function storageKey(propertyId: string): string {
  if (!isConversationObjectId(propertyId)) throw new VisitorConversationStorageError();
  return `${STORAGE_PREFIX}${propertyId.toLowerCase()}`;
}

async function removePropertyRecord(propertyId: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(storageKey(propertyId));
  } catch {
    throw new VisitorConversationStorageError();
  }
}

function validRecord(value: unknown, propertyId: string, now: number): value is StoredVisitorConversation {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<StoredVisitorConversation>;
  return (
    record.propertyId?.toLowerCase() === propertyId.toLowerCase() &&
    isVisitorSessionToken(record.token) &&
    isValidVisitorExpiry(record.expiresAt, now) &&
    (record.conversationId === undefined || isConversationObjectId(record.conversationId))
  );
}

export async function getVisitorCredentials(
  propertyId: string,
  now = Date.now(),
): Promise<StoredVisitorConversation | null> {
  let stored: string | null;
  try {
    stored = await SecureStore.getItemAsync(storageKey(propertyId));
  } catch {
    throw new VisitorConversationStorageError();
  }
  if (!stored) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    await removePropertyRecord(propertyId);
    return null;
  }
  if (!validRecord(parsed, propertyId, now)) {
    await removePropertyRecord(propertyId);
    return null;
  }
  return {
    propertyId: parsed.propertyId.toLowerCase(),
    token: parsed.token,
    expiresAt: parsed.expiresAt,
    ...(parsed.conversationId ? { conversationId: parsed.conversationId.toLowerCase() } : {}),
  };
}

export async function saveVisitorSession(propertyId: string, session: VisitorSession): Promise<StoredVisitorConversation> {
  const normalizedPropertyId = propertyId.toLowerCase();
  if (
    !isConversationObjectId(normalizedPropertyId) ||
    !isVisitorSessionToken(session.visitorSessionToken) ||
    !isValidVisitorExpiry(session.expiresAt)
  ) throw new VisitorConversationStorageError();
  const record: StoredVisitorConversation = {
    propertyId: normalizedPropertyId,
    token: session.visitorSessionToken,
    expiresAt: session.expiresAt,
  };
  try {
    await SecureStore.setItemAsync(storageKey(normalizedPropertyId), JSON.stringify(record));
  } catch {
    throw new VisitorConversationStorageError();
  }
  return record;
}

export async function saveVisitorConversationId(
  propertyId: string,
  conversationId: string,
): Promise<StoredVisitorConversation> {
  if (!isConversationObjectId(conversationId)) throw new VisitorConversationStorageError();
  const current = await getVisitorCredentials(propertyId);
  if (!current) throw new VisitorConversationStorageError();
  const record = { ...current, conversationId: conversationId.toLowerCase() };
  try {
    await SecureStore.setItemAsync(storageKey(propertyId), JSON.stringify(record));
  } catch {
    throw new VisitorConversationStorageError();
  }
  return record;
}

export async function clearVisitorCredentials(propertyId: string): Promise<void> {
  await removePropertyRecord(propertyId);
}

export async function clearVisitorConversationId(propertyId: string): Promise<StoredVisitorConversation | null> {
  const current = await getVisitorCredentials(propertyId);
  if (!current) return null;
  const record: StoredVisitorConversation = {
    propertyId: current.propertyId,
    token: current.token,
    expiresAt: current.expiresAt,
  };
  try {
    await SecureStore.setItemAsync(storageKey(propertyId), JSON.stringify(record));
  } catch {
    throw new VisitorConversationStorageError();
  }
  return record;
}
