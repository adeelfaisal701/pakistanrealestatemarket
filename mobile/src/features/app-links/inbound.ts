import type { Href } from 'expo-router';
import { preservePendingDestination } from '@/features/auth/pending-destination';
import { normalizeInboundWebsiteUrl } from '@/features/auth/protected-destination';

export const APP_LINK_DUPLICATE_WINDOW_MS = 2_000;

export interface InboundSystemPath {
  path: string;
  initial: boolean;
}

type PreserveDestination = typeof preservePendingDestination;

function scalar(value: unknown): string | undefined {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
}

/** Converts only a validated internal Href; it never accepts an external route string. */
export function internalPathFromHref(href: Href): string | undefined {
  if (typeof href === 'string') {
    const pathname = href.split('?')[0];
    return href.startsWith('/') && !href.startsWith('//') && !href.includes('\\') && !href.includes('#')
      && !/[\u0000-\u001f\u007f]/.test(href) && !pathname.split('/').some((segment) => segment === '.' || segment === '..')
      ? href
      : undefined;
  }
  if (!href || typeof href !== 'object' || typeof href.pathname !== 'string' || !href.pathname.startsWith('/')) return undefined;
  if (href.pathname.includes('\\') || /[?#\u0000-\u001f\u007f]/.test(href.pathname)
      || href.pathname.split('/').some((segment) => segment === '.' || segment === '..')) return undefined;

  const params = href.params && typeof href.params === 'object' ? href.params as Record<string, unknown> : {};
  const used = new Set<string>();
  let missingDynamicParam = false;
  let pathname = href.pathname.replace(/\[([^/\]]+)\]/g, (_match, key: string) => {
    const value = scalar(params[key]);
    if (value === undefined) {
      missingDynamicParam = true;
      return '';
    }
    used.add(key);
    return encodeURIComponent(value);
  });
  if (missingDynamicParam || !pathname || /\[[^\]]+\]/.test(pathname) || pathname.includes('//')) return undefined;

  const query = new URLSearchParams();
  for (const [key, raw] of Object.entries(params)) {
    if (used.has(key)) continue;
    const value = scalar(raw);
    if (value === undefined) return undefined;
    query.append(key, value);
  }
  const suffix = query.toString();
  return suffix ? `${pathname}?${suffix}` : pathname;
}

function fingerprint(path: string) {
  try {
    return new URL(path).toString();
  } catch {
    return path;
  }
}

/**
 * Creates an isolated handler so cold/warm delivery shares one dedupe window.
 * Returning null tells Expo Router to stay on the current safe route.
 */
export function createInboundAppLinkHandler(preserve: PreserveDestination = preservePendingDestination) {
  const recent = new Map<string, number>();

  return (event: InboundSystemPath, now = Date.now()): string | null => {
    const key = fingerprint(event.path);
    for (const [fingerprintKey, handledAt] of recent) {
      if (now < handledAt || now - handledAt > APP_LINK_DUPLICATE_WINDOW_MS) recent.delete(fingerprintKey);
    }
    if (recent.has(key)) return null;

    const normalized = normalizeInboundWebsiteUrl(event.path);
    let target: string | undefined;
    if (normalized.kind === 'native') {
      target = internalPathFromHref(normalized.route);
    } else if (normalized.kind === 'protected') {
      const result = preserve(event.path, now);
      if (result.kind === 'pending') target = result.loginRoute;
    }

    if (!target) return null;
    recent.set(key, now);
    return target;
  };
}

export const redirectInboundSystemPath = createInboundAppLinkHandler();
