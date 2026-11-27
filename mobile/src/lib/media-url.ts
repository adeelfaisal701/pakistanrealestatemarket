/**
 * Media URL handling. Pure functions (no native modules) so they are directly testable.
 *
 * Website parity: frontend/src/lib/api-client.ts normalizeLoopbackImageUrls /
 * normalizeLoopbackImageUrl / isLocalNetworkHost — an absolute property-image URL
 * that points at a loopback or private-network backend host (a misconfigured
 * PROPERTY_IMAGE_PUBLIC_BASE_URL, e.g. http://localhost:5000/api/v1/...) is turned
 * back into its relative /api/v1/properties/images/... path. Every other value is
 * left unchanged, exactly as on the website.
 */

const PROPERTY_IMAGE_PATH = '/api/v1/properties/images/';

/** Same host rules as the website's isLocalNetworkHost. */
export function isLocalNetworkHost(hostname: string): boolean {
  if (['localhost', '127.0.0.1', '::1'].includes(hostname)) return true;
  const octets = hostname.split('.').map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    return false;
  }
  return (
    octets[0] === 10 ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168) ||
    (octets[0] === 169 && octets[1] === 254)
  );
}

/** Website normalizeLoopbackImageUrl. */
export function normalizeLoopbackImageUrl(value: string): string {
  if (!/^https?:\/\//i.test(value)) return value;
  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (!isLocalNetworkHost(hostname) || !url.pathname.startsWith(PROPERTY_IMAGE_PATH)) return value;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return value;
  }
}

/** Website normalizeLoopbackImageUrls: rewrites every string in a response body, in place. */
export function normalizeLoopbackImageUrls(value: unknown, seen = new WeakSet<object>()): void {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const item: unknown = value[index];
      if (typeof item === 'string') value[index] = normalizeLoopbackImageUrl(item);
      else normalizeLoopbackImageUrls(item, seen);
    }
    return;
  }
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') (value as Record<string, unknown>)[key] = normalizeLoopbackImageUrl(item);
    else normalizeLoopbackImageUrls(item, seen);
  }
}

/**
 * Resolves a backend media value to a URL the app can load, or undefined.
 * - http(s) URLs: loopback/private-network property-image URLs become relative
 *   (as on the website); public URLs are kept unchanged.
 * - Relative /api/... paths: resolved against the API origin (the website
 *   resolves them against its own origin, which proxies /api to the backend).
 * - Anything else is rejected: other schemes (javascript:, data:, file:, …),
 *   protocol-relative (//host), backslashes, control characters, ".." segments,
 *   and relative values without a leading slash.
 */
export function resolveMediaUrl(value: string | null | undefined, apiOrigin: string): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001f\\]/.test(trimmed)) return undefined;
  const normalized = normalizeLoopbackImageUrl(trimmed);
  if (/^https?:\/\//i.test(normalized)) {
    try {
      const url = new URL(normalized);
      if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname || url.username || url.password) return undefined;
      return normalized;
    } catch {
      return undefined;
    }
  }
  if (!normalized.startsWith('/') || normalized.startsWith('//')) return undefined;
  const path = normalized.split(/[?#]/)[0];
  if (path.split('/').some((segment) => {
    let decoded = segment;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return true;
    }
    return decoded === '..' || decoded.includes('/') || decoded.includes('\\');
  })) {
    return undefined;
  }
  return `${apiOrigin}${normalized}`;
}
