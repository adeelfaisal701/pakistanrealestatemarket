import { redirectInboundSystemPath, type InboundSystemPath } from '@/features/app-links/inbound';

/** Handles both Expo Router cold-start and already-running native URL delivery. */
export function redirectSystemPath(event: InboundSystemPath): string | null {
  try {
    return redirectInboundSystemPath(event);
  } catch {
    // Never let a malformed native intent crash routing or fabricate a route.
    return null;
  }
}
