import type { Href } from 'expo-router';
import { homeRouteFor } from '@/features/auth/roles';
import { preservePendingDestination } from '@/features/auth/pending-destination';
import { useSession } from '@/features/auth/session-store';
import { currentAgentSession } from '@/features/agent/session';
import { currentBuyerSession } from '@/features/buyer/session';
import { PUBLIC_MARKETPLACE_ORIGIN } from '@/features/property-details/contact-actions';

interface NavigationRouter {
  push: (href: Href) => void;
}

export const PUBLIC_MAINTENANCE_URL = `${PUBLIC_MARKETPLACE_ORIGIN}/maintenance`;

export function markMaintenanceTiming(event: string) {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.info(`[Maintenance] ${event} ${performance.now().toFixed(1)} ms`);
  }
}

function preserve(path: string, fallback: '/login' | '/care-login'): Href {
  const result = preservePendingDestination(`${PUBLIC_MARKETPLACE_ORIGIN}${path}`);
  return result.kind === 'pending' ? result.loginRoute : fallback;
}

export function currentAccountHref(): Href {
  const { user, area } = useSession.getState();
  return user ? homeRouteFor(user, area) ?? '/home' : '/home';
}

/** Opens the public Maintenance page. Account workspaces keep their own routes. */
export function openHomeMaintenance(router: NavigationRouter) {
  markMaintenanceTiming('tap');
  router.push('/maintenance' as Href);
}

/** Opens buyer notifications or securely preserves that exact destination for login. */
export function openBuyerNotifications(router: NavigationRouter) {
  const { status, user } = useSession.getState();
  if (status !== 'signedIn' || !user) {
    router.push(preserve('/buyer/notifications', '/login'));
    return;
  }
  const session = currentBuyerSession();
  if (user.role === 'buyer' && session?.accountId === user.id) {
    router.push({ pathname: '/buyer', params: { view: 'notifications', buyerSession: String(session.version) } });
    return;
  }
  router.push(currentAccountHref());
}

/** Opens the existing agent editor and retains all role/profile guards. */
export function openAgentPropertyCreate(router: NavigationRouter) {
  const { status, user } = useSession.getState();
  if (status !== 'signedIn' || !user) {
    router.push(preserve('/agent/add-property', '/login'));
    return;
  }
  if (user.role !== 'agent') {
    router.push('/agent-required');
    return;
  }
  if (!user.profileComplete) {
    router.push('/agent/profile-completion');
    return;
  }
  const session = currentAgentSession();
  if (!session || session.accountId !== user.id) {
    router.push('/agent');
    return;
  }
  router.push({ pathname: '/agent', params: { view: 'create', agentSession: String(session.version) } });
}
