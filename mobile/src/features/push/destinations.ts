import { currentAgentSession } from '@/features/agent/session';
import { resolveProtectedDestination } from '@/features/auth/protected-destination';
import type { SessionUser } from '@/features/auth/types';
import { notificationHref, type BuyerNotification } from '@/features/buyer/notifications';
import { currentBuyerSession } from '@/features/buyer/session';
import { projectHref, propertyHref } from '@/features/marketplace/routes';
import { currentCareSession } from '@/features/property-care/session';
import { notificationRequest } from '@/features/property-care/validation';

const objectId = /^[a-f\d]{24}$/i;
const projectSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export interface PushReference {
  feed: 'buyer' | 'user';
  notificationId: string;
  area: 'care' | 'marketplace';
}

export function parsePushReference(data: unknown): PushReference | undefined {
  if (!data || typeof data !== 'object') return;
  const { feed, notificationId, area } = data as Partial<PushReference>;
  if ((feed !== 'buyer' && feed !== 'user') || typeof notificationId !== 'string' || !objectId.test(notificationId) ||
      (area !== 'care' && area !== 'marketplace') || (feed === 'buyer' && area !== 'marketplace')) return;
  return { feed, notificationId: notificationId.toLowerCase(), area };
}

export function pushDestination(reference: PushReference, record: BuyerNotification & { link?: string | null }, user: SessionUser) {
  if (record.id !== reference.notificationId) return;
  const buyerSession = currentBuyerSession();
  const careSession = currentCareSession();
  const agentSession = currentAgentSession();
  if (reference.feed === 'buyer') {
    return user.role === 'buyer' && buyerSession?.accountId === user.id
      ? notificationHref(record, buyerSession.version) : undefined;
  }
  const link = typeof record.link === 'string' ? record.link : '';
  const context = { user, buyerSession, careSession, agentSession };
  if (reference.area === 'care' && (user.role === 'buyer' || user.role === 'technician')) {
    const id = notificationRequest(link, user.role);
    if (!id) return;
    const resolved = resolveProtectedDestination(
      { area: user.role === 'buyer' ? 'care' : 'technician', view: 'detail', id },
      context,
    );
    return resolved.kind === 'route' ? resolved.route : undefined;
  }
  if (user.role === 'agent' && reference.area === 'marketplace' &&
      (link === '/agent/verification?kind=agent' || link === '/agent/verification?kind=agency')) {
    const view = link.endsWith('agency') ? 'agency-verification' : 'verification';
    const resolved = resolveProtectedDestination({ area: 'agent', view }, context);
    return resolved.kind === 'route' ? resolved.route : undefined;
  }
  if (user.role === 'agent' && reference.area === 'marketplace' &&
      (link === '/agent/promotion-credits?kind=agent' || link === '/agent/promotion-credits?kind=agency')) {
    const view = link.endsWith('agency') ? 'agency-promotion-credits' : 'promotion-credits';
    const resolved = resolveProtectedDestination({ area: 'agent', view }, context);
    return resolved.kind === 'route' ? resolved.route : undefined;
  }
  const [root, section, id, action, extra] = link.split('/');
  if (root || extra !== undefined) return;
  if (section === 'projects' && id && action === undefined && id.length <= 160 && projectSlug.test(id)) return projectHref(id);
  if (section === 'property' && id && action === undefined && objectId.test(id)) return propertyHref(id);
  if (section !== 'agent' || user.role !== 'agent') return;
  if (id === 'conversations' && action && objectId.test(action) && agentSession?.accountId === user.id) {
    return { pathname: '/agent' as const, params: { view: 'conversation', id: action, agentSession: String(agentSession.version) } };
  }
  if (action !== undefined || (id !== 'requirements' && id !== 'listings' && id !== 'leads' && id !== 'ads')) return;
  const resolved = resolveProtectedDestination({ area: 'agent', view: id }, context);
  return resolved.kind === 'route' ? resolved.route : undefined;
}
