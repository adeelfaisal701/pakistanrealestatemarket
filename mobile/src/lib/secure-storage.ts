import * as SecureStore from 'expo-secure-store';

/**
 * Session storage in the Android Keystore-backed secure store. Mirrors the
 * website's `auth_token` / `auth_user` localStorage entries (same contents),
 * plus the sign-in area used to pick the same home as the website.
 */
const TOKEN_KEY = 'auth_token';
const USER_KEY = 'auth_user';
const AREA_KEY = 'auth_area';

// Never reuse a token in this process after logout or a failed partial login,
// even when the native store cannot delete its persisted copy.
let sessionCleared = false;

// Native writes cannot be cancelled. Finish each operation before newer
// credentials are written, and skip queued work whose session has ended.
let writes: Promise<void> = Promise.resolve();
function serializeWrite(operation: () => Promise<void>): Promise<void> {
  const result = writes.then(operation);
  writes = result.catch(() => undefined);
  return result;
}

async function deleteCredentials(): Promise<void> {
  const results = await Promise.allSettled(
    [TOKEN_KEY, USER_KEY, AREA_KEY].map((key) => SecureStore.deleteItemAsync(key)),
  );
  if (results.some((result) => result.status === 'rejected')) throw new SessionStorageError();
}

export class SessionStorageError extends Error {
  constructor() {
    super('Unable to access secure session storage. Please try again.');
    this.name = 'SessionStorageError';
  }
}

export async function getToken(): Promise<string | null> {
  if (sessionCleared) return null;
  try {
    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    return sessionCleared ? null : token;
  } catch {
    throw new SessionStorageError();
  }
}

export async function getStoredArea(): Promise<string | null> {
  if (sessionCleared) return null;
  try {
    const area = await SecureStore.getItemAsync(AREA_KEY);
    return sessionCleared ? null : area;
  } catch {
    throw new SessionStorageError();
  }
}

export async function saveSession(token: string, user: unknown, area: string, isCurrent = () => true): Promise<void> {
  if (!isCurrent()) return;
  sessionCleared = true;
  await serializeWrite(async () => {
    if (!isCurrent()) return;
    try {
      // Commit the token last so interrupted metadata writes cannot sign in.
      await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
      if (!isCurrent()) return;
      await SecureStore.setItemAsync(AREA_KEY, area);
      if (!isCurrent()) return;
      await SecureStore.setItemAsync(TOKEN_KEY, token);
      if (isCurrent()) sessionCleared = false;
    } catch {
      // A newer login/logout owns cleanup once this operation is obsolete.
      if (isCurrent()) await deleteCredentials().catch(() => undefined);
      throw new SessionStorageError();
    }
  });
}

export async function saveUser(user: unknown, isCurrent = () => true): Promise<void> {
  await serializeWrite(async () => {
    if (!isCurrent()) return;
    try {
      await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
    } catch {
      throw new SessionStorageError();
    }
  });
}

export async function clearSession(): Promise<void> {
  sessionCleared = true;
  await serializeWrite(deleteCredentials);
}
