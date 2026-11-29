import type { Href } from 'expo-router';
import { normalizeWebsiteUrl, type WebsiteUrlNormalization } from '@/features/marketplace/url-normalization';
import { categories } from '@/features/property-care/validation';

const OBJECT_ID = /^[a-f\d]{24}$/i;
const SESSION_MARKERS = new Set(['buyerSession', 'careSession', 'agentSession']);

const BUYER_VIEWS: ReadonlyMap<string, 'profile' | 'saved-properties' | 'saved-searches' | 'inquiries' | 'notifications' | 'requirements'> = new Map([
  ['profile', 'profile'],
  ['saved-properties', 'saved-properties'],
  ['saved-searches', 'saved-searches'],
  ['inquiries', 'inquiries'],
  ['notifications', 'notifications'],
  ['requirements', 'requirements'],
] as const);
const CARE_VIEWS: ReadonlyMap<string, 'requests' | 'history' | 'quotations' | 'payments' | 'passport' | 'complaints' | 'notifications'> = new Map([
  ['requests', 'requests'],
  ['history', 'history'],
  ['quotations', 'quotations'],
  ['payments', 'payments'],
  ['passport', 'passport'],
  ['complaints', 'complaints'],
  ['notifications', 'notifications'],
] as const);
const TECHNICIAN_VIEWS: ReadonlyMap<string, 'jobs' | 'history' | 'profile' | 'notifications'> = new Map([
  ['jobs', 'jobs'],
  ['history', 'history'],
  ['profile', 'profile'],
  ['updates', 'notifications'],
] as const);
const AGENT_VIEWS: ReadonlyMap<string, 'listings' | 'create' | 'ads' | 'leads' | 'agency' | 'requirements'> = new Map([
  ['listings', 'listings'],
  ['add-property', 'create'],
  ['ads', 'ads'],
  ['leads', 'leads'],
  ['agency-profile', 'agency'],
  ['requirements', 'requirements'],
] as const);

export type ProtectedDestination =
  | { area: 'buyer'; view: 'dashboard' | 'profile' | 'saved-properties' | 'saved-searches' | 'inquiries' | 'notifications' | 'requirements' }
  | { area: 'buyer'; view: 'conversation' | 'requirement'; id: string }
  | { area: 'buyer'; view: 'create-requirement' }
  | { area: 'care'; view: 'dashboard' | 'requests' | 'history' | 'quotations' | 'payments' | 'passport' | 'complaints' | 'notifications' }
  | { area: 'care'; view: 'new'; category?: string }
  | { area: 'care'; view: 'detail'; id: string }
  | { area: 'technician'; view: 'dashboard' | 'jobs' | 'history' | 'profile' | 'notifications' }
  | { area: 'technician'; view: 'detail'; id: string }
  | { area: 'agent'; view: 'dashboard' | 'listings' | 'create' | 'ads' | 'leads' | 'agency' | 'requirements' | 'verification' | 'agency-verification' | 'promotion-credits' | 'agency-promotion-credits' }
  | { area: 'agent'; view: 'edit'; id: string };

export type ProtectedRole = 'buyer' | 'agent' | 'technician';
export type ProtectedLoginRoute = '/login' | '/care-login';

export type InboundWebsiteNormalization = WebsiteUrlNormalization | {
  kind: 'protected';
  destination: ProtectedDestination;
  requiredRole: ProtectedRole;
  loginRoute: ProtectedLoginRoute;
};

export type DestinationResolution =
  | { kind: 'route'; route: Href }
  | { kind: 'discarded'; reason: 'invalid-destination' | 'wrong-role' | 'profile-incomplete' | 'session-unavailable' };

export interface DestinationSessionContext {
  user: { id: string; role: string; profileComplete: boolean };
  buyerSession?: { accountId: string; version: number };
  careSession?: { accountId: string; role: 'buyer' | 'technician'; version: number };
  agentSession?: { accountId: string; version: number };
}

const rejected = (reason: Extract<WebsiteUrlNormalization, { kind: 'rejected' }>['reason']): WebsiteUrlNormalization => ({ kind: 'rejected', reason });

function decodedSegments(url: URL): string[] | undefined {
  let path = url.pathname;
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  if (path === '/') return [];
  const raw = path.slice(1).split('/');
  try {
    const segments = raw.map((segment) => decodeURIComponent(segment));
    return segments.some((segment) => !segment || /[/\\?#]/.test(segment)) ? undefined : segments;
  } catch {
    return undefined;
  }
}

function singleQuery(url: URL, allowed: readonly string[]): Map<string, string> | WebsiteUrlNormalization {
  const values = new Map<string, string>();
  const allow = new Set(allowed);
  for (const key of new Set(url.searchParams.keys())) {
    if (SESSION_MARKERS.has(key)) return rejected('session-marker-not-allowed');
    if (!allow.has(key)) return rejected('unsupported-query');
    const all = url.searchParams.getAll(key);
    if (all.length !== 1) return rejected('duplicate-query');
    values.set(key, all[0]);
  }
  return values;
}

function objectId(value: string | undefined): string | undefined {
  return value && OBJECT_ID.test(value) ? value.toLowerCase() : undefined;
}

function protectedResult(destination: ProtectedDestination): InboundWebsiteNormalization {
  const requiredRole = destination.area === 'agent' ? 'agent' : destination.area === 'technician' ? 'technician' : 'buyer';
  return {
    kind: 'protected',
    destination,
    requiredRole,
    loginRoute: destination.area === 'care' || destination.area === 'technician' ? '/care-login' : '/login',
  };
}

function normalizeBuyer(url: URL, segments: string[], fallback: WebsiteUrlNormalization): InboundWebsiteNormalization {
  if (segments.length === 1) {
    return url.search ? rejected('unexpected-query') : protectedResult({ area: 'buyer', view: 'dashboard' });
  }
  if (segments.length === 2 && segments[1] === 'inquiries') {
    const query = singleQuery(url, ['conversation']);
    if (!(query instanceof Map)) return query;
    if (!query.size) return protectedResult({ area: 'buyer', view: 'inquiries' });
    const id = objectId(query.get('conversation'));
    return id ? protectedResult({ area: 'buyer', view: 'conversation', id }) : rejected('invalid-identifier');
  }
  if (segments.length === 2 && segments[1] === 'requirements') {
    const query = singleQuery(url, ['create']);
    if (!(query instanceof Map)) return query;
    if (!query.size) return protectedResult({ area: 'buyer', view: 'requirements' });
    return query.get('create') === '1'
      ? protectedResult({ area: 'buyer', view: 'create-requirement' })
      : rejected('invalid-query');
  }
  if (segments.length === 2) {
    const view = BUYER_VIEWS.get(segments[1]);
    if (view) return url.search ? rejected('unexpected-query') : protectedResult({ area: 'buyer', view });
  }
  if (segments.length === 3 && segments[1] === 'requirements') {
    if (url.search) return rejected('unexpected-query');
    const id = objectId(segments[2]);
    return id ? protectedResult({ area: 'buyer', view: 'requirement', id }) : rejected('invalid-identifier');
  }
  return fallback;
}

function normalizeCare(url: URL, segments: string[], fallback: WebsiteUrlNormalization): InboundWebsiteNormalization {
  if (segments.length === 1) {
    return url.search ? rejected('unexpected-query') : protectedResult({ area: 'care', view: 'dashboard' });
  }
  if (segments.length === 2 && segments[1] === 'new') {
    const query = singleQuery(url, ['category']);
    if (!(query instanceof Map)) return query;
    const category = query.get('category');
    if (category !== undefined && !categories.includes(category)) return rejected('invalid-query');
    return protectedResult({ area: 'care', view: 'new', ...(category ? { category } : {}) });
  }
  if (segments.length === 2) {
    const view = CARE_VIEWS.get(segments[1]);
    if (view) return url.search ? rejected('unexpected-query') : protectedResult({ area: 'care', view });
  }
  if (segments.length === 3 && segments[1] === 'requests') {
    if (url.search) return rejected('unexpected-query');
    const id = objectId(segments[2]);
    return id ? protectedResult({ area: 'care', view: 'detail', id }) : rejected('invalid-identifier');
  }
  return fallback;
}

function normalizeTechnician(url: URL, segments: string[], fallback: WebsiteUrlNormalization): InboundWebsiteNormalization {
  if (segments.length === 1) {
    return url.search ? rejected('unexpected-query') : protectedResult({ area: 'technician', view: 'dashboard' });
  }
  if (segments.length === 2) {
    const view = TECHNICIAN_VIEWS.get(segments[1]);
    if (view) return url.search ? rejected('unexpected-query') : protectedResult({ area: 'technician', view });
  }
  if (segments.length === 3 && segments[1] === 'jobs') {
    if (url.search) return rejected('unexpected-query');
    const id = objectId(segments[2]);
    return id ? protectedResult({ area: 'technician', view: 'detail', id }) : rejected('invalid-identifier');
  }
  return fallback;
}

function normalizeAgent(url: URL, segments: string[], fallback: WebsiteUrlNormalization): InboundWebsiteNormalization {
  if (segments.length === 1) {
    return url.search ? rejected('unexpected-query') : protectedResult({ area: 'agent', view: 'dashboard' });
  }
  if (segments.length === 2) {
    const view = AGENT_VIEWS.get(segments[1]);
    if (view) return url.search ? rejected('unexpected-query') : protectedResult({ area: 'agent', view });
  }
  if (segments.length === 4 && segments[1] === 'listings' && segments[3] === 'edit') {
    if (url.search) return rejected('unexpected-query');
    const id = objectId(segments[2]);
    return id ? protectedResult({ area: 'agent', view: 'edit', id }) : rejected('invalid-identifier');
  }
  return fallback;
}

/** Adds the approved protected website contract without changing Phase 6D-1 public normalization. */
export function normalizeInboundWebsiteUrl(input: string): InboundWebsiteNormalization {
  const fallback = normalizeWebsiteUrl(input);
  if (fallback.kind !== 'browser' || fallback.reason !== 'unsupported-destination') return fallback;

  const url = new URL(input);
  const segments = decodedSegments(url);
  if (!segments) return rejected('invalid-path');
  if (url.hash) return rejected('fragment-not-allowed');

  switch (segments[0]) {
    case 'buyer': return normalizeBuyer(url, segments, fallback);
    case 'care': return normalizeCare(url, segments, fallback);
    case 'technician': return normalizeTechnician(url, segments, fallback);
    case 'agent': return normalizeAgent(url, segments, fallback);
    default: return fallback;
  }
}

function validVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function exactKeys(value: object, required: readonly string[], optional: readonly string[] = []) {
  const allowed = new Set([...required, ...optional]);
  return Object.keys(value).every((key) => allowed.has(key)) && required.every((key) => key in value);
}

function validDestination(destination: ProtectedDestination): boolean {
  if (!destination || typeof destination !== 'object') return false;
  if ('id' in destination && !objectId(destination.id)) return false;
  switch (destination.area) {
    case 'buyer':
      if (destination.view === 'conversation' || destination.view === 'requirement') return exactKeys(destination, ['area', 'view', 'id']);
      return ['dashboard', 'profile', 'saved-properties', 'saved-searches', 'inquiries', 'notifications', 'requirements', 'create-requirement'].includes(destination.view)
        && exactKeys(destination, ['area', 'view']);
    case 'care':
      if (destination.view === 'detail') return exactKeys(destination, ['area', 'view', 'id']);
      if (destination.view === 'new') {
        return (destination.category === undefined || categories.includes(destination.category))
          && exactKeys(destination, ['area', 'view'], ['category']);
      }
      return ['dashboard', 'requests', 'history', 'quotations', 'payments', 'passport', 'complaints', 'notifications'].includes(destination.view)
        && exactKeys(destination, ['area', 'view']);
    case 'technician':
      if (destination.view === 'detail') return exactKeys(destination, ['area', 'view', 'id']);
      return ['dashboard', 'jobs', 'history', 'profile', 'notifications'].includes(destination.view)
        && exactKeys(destination, ['area', 'view']);
    case 'agent':
      if (destination.view === 'edit') return exactKeys(destination, ['area', 'view', 'id']);
      return ['dashboard', 'listings', 'create', 'ads', 'leads', 'agency', 'requirements', 'verification', 'agency-verification', 'promotion-credits', 'agency-promotion-credits'].includes(destination.view)
        && exactKeys(destination, ['area', 'view']);
    default:
      return false;
  }
}

/** Revalidates a pending descriptor and creates only current process-local markers. */
export function resolveProtectedDestination(destination: ProtectedDestination, context: DestinationSessionContext): DestinationResolution {
  if (!validDestination(destination)) return { kind: 'discarded', reason: 'invalid-destination' };
  const { user } = context;
  const expectedRole: ProtectedRole = destination.area === 'agent' ? 'agent' : destination.area === 'technician' ? 'technician' : 'buyer';
  if (user.role !== expectedRole) return { kind: 'discarded', reason: 'wrong-role' };

  if (destination.area === 'buyer') {
    const session = context.buyerSession;
    if (!session || session.accountId !== user.id || !validVersion(session.version)) return { kind: 'discarded', reason: 'session-unavailable' };
    if (destination.view === 'dashboard') return { kind: 'route', route: '/buyer' as Href };
    const params: Record<string, string> = { view: destination.view, buyerSession: String(session.version) };
    if ('id' in destination) params.id = objectId(destination.id)!;
    return { kind: 'route', route: { pathname: '/buyer', params } as Href };
  }

  if (destination.area === 'care' || destination.area === 'technician') {
    const session = context.careSession;
    const role = destination.area === 'care' ? 'buyer' : 'technician';
    if (!session || session.accountId !== user.id || session.role !== role || !validVersion(session.version)) {
      return { kind: 'discarded', reason: 'session-unavailable' };
    }
    const pathname = destination.area === 'care' ? '/care' : '/technician';
    if (destination.view === 'dashboard') return { kind: 'route', route: pathname as Href };
    const params: Record<string, string> = { view: destination.view, careSession: String(session.version) };
    if ('id' in destination) params.id = objectId(destination.id)!;
    if ('category' in destination && destination.category) params.category = destination.category;
    return { kind: 'route', route: { pathname, params } as Href };
  }

  if (user.profileComplete !== true) return { kind: 'discarded', reason: 'profile-incomplete' };
  const session = context.agentSession;
  if (!session || session.accountId !== user.id || !validVersion(session.version)) return { kind: 'discarded', reason: 'session-unavailable' };
  if (destination.view === 'dashboard') return { kind: 'route', route: '/agent' as Href };
  const params: Record<string, string> = { view: destination.view, agentSession: String(session.version) };
  if ('id' in destination) params.id = objectId(destination.id)!;
  return { kind: 'route', route: { pathname: '/agent', params } as Href };
}
