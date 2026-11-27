import type { Href } from 'expo-router';
import { propertyHref } from '@/features/marketplace/routes';

/** Returns a public property route only for a complete backend record identifier. */
export function agentToolPropertyHref(id: unknown, title?: string): Href | undefined {
  return typeof id === 'string' && /^[a-f\d]{24}$/i.test(id) ? propertyHref(id.toLowerCase(), title) : undefined;
}
