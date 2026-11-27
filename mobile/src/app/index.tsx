import { useEffect } from 'react';
import { Redirect, useRouter } from 'expo-router';
import { PendingDestinationRestorer } from '@/components/auth/PendingDestinationRestorer';
import { MarketplaceHome } from '@/components/marketplace/MarketplaceHome';
import { homeRouteFor } from '@/features/auth/roles';
import { useSession } from '@/features/auth/session-store';

/**
 * App entry.
 * - Signed-in users go to the starting screen for their backend-verified role (Phase 2).
 * - A session that just ended (expired/rejected token) goes to the sign-in
 *   screen with its notice, as the website redirects to /login on 401.
 * - Otherwise this is the website's public homepage (Phase 3 marketplace home).
 */
export default function Entry() {
  const router = useRouter();
  const status = useSession((state) => state.status);
  const user = useSession((state) => state.user);
  const area = useSession((state) => state.area);
  const notice = useSession((state) => state.notice);
  const afterSignOut = useSession((state) => state.afterSignOut);
  const consumeAfterSignOut = useSession((state) => state.consumeAfterSignOut);

  useEffect(() => {
    // After an explicit sign-out the guards land here; continue to the website's sign-in page.
    if (status === 'signedOut' && afterSignOut) {
      consumeAfterSignOut();
      router.replace(afterSignOut);
    }
  }, [status, afterSignOut, consumeAfterSignOut, router]);

  if (status === 'signedIn' && user) {
    const home = homeRouteFor(user, area);
    if (home) return <PendingDestinationRestorer fallback={home} />;
  }
  if (status === 'signedOut' && notice && !afterSignOut) return <Redirect href="/login" />;

  return <MarketplaceHome />;
}
