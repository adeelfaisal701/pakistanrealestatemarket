import * as SecureStore from 'expo-secure-store';
import { createUuidV4, isUuidV4 } from '@/features/analytics/identifiers';

// Retain the Phase 1 key so existing installations keep the same anonymous
// visitor. Property and promotion analytics now share it, as on the website.
const VISITOR_KEY = 'promo_analytics_visitor';
let inMemoryVisitor: string | undefined;
let pendingVisitor: Promise<string> | undefined;

async function loadVisitor(): Promise<string> {
  try {
    const stored = await SecureStore.getItemAsync(VISITOR_KEY);
    if (isUuidV4(stored)) {
      inMemoryVisitor = stored;
      return stored;
    }
  } catch {
    // Optional analytics must not break property or promotion screens.
  }

  const created = createUuidV4();
  inMemoryVisitor = created;
  try {
    await SecureStore.setItemAsync(VISITOR_KEY, created);
  } catch {
    // The process-stable fallback still prevents a new ID on every render.
  }
  return created;
}

export function getAnalyticsVisitorId(): Promise<string> {
  if (inMemoryVisitor) return Promise.resolve(inMemoryVisitor);
  pendingVisitor ??= loadVisitor().finally(() => {
    pendingVisitor = undefined;
  });
  return pendingVisitor;
}
