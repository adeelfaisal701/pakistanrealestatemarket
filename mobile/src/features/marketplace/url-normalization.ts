import type { Href } from 'expo-router';
import { PUBLIC_MARKETPLACE_ORIGIN } from '@/features/property-details/contact-actions';
import { agenciesHref, agencyHref, agentHref, projectHref, projectsHref, propertyHref } from './routes';

export const APPROVED_WEBSITE_ORIGINS = [PUBLIC_MARKETPLACE_ORIGIN] as const;

const OBJECT_ID = /^[a-f\d]{24}$/i;
const WEBSITE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PROJECT_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SESSION_MARKERS = new Set(['buyerSession', 'careSession', 'agentSession']);
const PROPERTY_TYPES = new Set(['House', 'Flat', 'Upper Portion', 'Lower Portion', 'Plot', 'Commercial']);
const AREA_UNITS = new Set(['Marla', 'Kanal', 'SqFt', 'SqYd']);
const SORTS = new Set(['newest', 'price_asc', 'price_desc', 'featured']);
const FEATURES = new Set([
  'rooms:tvLounges',
  'rooms:kitchens',
  'outdoor:lawnGardens',
  'outdoor:openParking',
  'interior:centralAc',
  'interior:solarSystem',
  'community:gatedCommunity',
  'community:swimmingPool',
  'nearby:school',
  'nearby:hospital',
]);
const SEARCH_KEYS = new Set([
  'purpose', 'city', 'keyword', 'area', 'propertyType', 'minPrice', 'maxPrice',
  'minArea', 'maxArea', 'areaUnit', 'bedrooms', 'feature', 'sortBy', 'page', 'limit',
]);

export type NativeUrlSource = 'property' | 'agent' | 'agents' | 'agency' | 'agencies' | 'project' | 'projects' | 'properties';

export type BrowserFallbackReason =
  | 'browser-only'
  | 'unsupported-destination'
  | 'agency-name-url'
  | 'agency-resolution-required'
  | 'agency-not-found'
  | 'agency-slug-ambiguous';

export type UrlRejectionReason =
  | 'malformed-url'
  | 'unsupported-scheme'
  | 'unapproved-origin'
  | 'credentials-not-allowed'
  | 'malformed-encoding'
  | 'invalid-path'
  | 'invalid-identifier'
  | 'invalid-slug'
  | 'fragment-not-allowed'
  | 'unexpected-query'
  | 'unsupported-query'
  | 'duplicate-query'
  | 'invalid-query'
  | 'session-marker-not-allowed';

export type WebsiteUrlNormalization =
  | { kind: 'native'; source: NativeUrlSource; route: Href }
  | { kind: 'browser'; reason: BrowserFallbackReason; browserUrl: string }
  | { kind: 'rejected'; reason: UrlRejectionReason };

export interface WebsiteUrlNormalizationOptions {
  /**
   * Exact public agency names from an authoritative public catalog. The
   * existing all-public-agents endpoint can supply these names without
   * guessing a display name from the slug.
   */
  agencyNames?: readonly string[];
}

type NativeResult = Extract<WebsiteUrlNormalization, { kind: 'native' }>;
type RejectedResult = Extract<WebsiteUrlNormalization, { kind: 'rejected' }>;

const native = (source: NativeUrlSource, route: Href): NativeResult => ({ kind: 'native', source, route });
const rejected = (reason: UrlRejectionReason): RejectedResult => ({ kind: 'rejected', reason });
const browser = (url: URL, reason: BrowserFallbackReason): WebsiteUrlNormalization => ({
  kind: 'browser', reason, browserUrl: url.toString(),
});

/** Matches the website's public SEO slug algorithm. */
export function websiteSlugify(input: string, maxLength = 80): string {
  const stopWords = new Set(['a', 'an', 'the', 'in', 'at', 'of', 'and']);
  const words = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((word) => word && !stopWords.has(word));
  let slug = '';
  for (const word of words) {
    const next = slug ? `${slug}-${word}` : word;
    if (next.length > maxLength) break;
    slug = next;
  }
  return slug;
}

/** Deduplicates exact public agency names the same way the website resolver does. */
export function publicAgencyNames(records: readonly { agencyName?: string | null }[]): string[] {
  const names = new Map<string, string>();
  for (const record of records) {
    const name = record.agencyName?.trim().replace(/\s+/g, ' ');
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()];
}

function hasMalformedEncoding(value: string): boolean {
  try {
    decodeURIComponent(value.replace(/\+/g, '%20'));
    return false;
  } catch {
    return true;
  }
}

function decodedSegments(url: URL): string[] | undefined {
  let path = url.pathname;
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  if (!path.startsWith('/') || path.includes('//')) return undefined;
  const raw = path.slice(1).split('/');
  if (raw.some((segment) => !segment)) return path === '/' ? [] : undefined;
  try {
    const segments = raw.map((segment) => decodeURIComponent(segment));
    return segments.some((segment) => !segment || /[/\\?#]/.test(segment)) ? undefined : segments;
  } catch {
    return undefined;
  }
}

function recordId(segment: string, allowBare: boolean): { id: string; slug?: string } | undefined {
  if (OBJECT_ID.test(segment)) return allowBare ? { id: segment.toLowerCase() } : undefined;
  if (segment.length < 26) return undefined;
  const separator = segment.length - 25;
  if (segment[separator] !== '-') return undefined;
  const slug = segment.slice(0, separator);
  const id = segment.slice(separator + 1);
  if (!OBJECT_ID.test(id) || slug.length > 80 || !WEBSITE_SLUG.test(slug)) return undefined;
  // A second ObjectId-looking path token makes the record suffix ambiguous.
  if (slug.split('-').some((token) => OBJECT_ID.test(token))) return undefined;
  return { slug, id: id.toLowerCase() };
}

function singleValues(params: URLSearchParams): Map<string, string> | RejectedResult {
  const values = new Map<string, string>();
  for (const key of new Set(params.keys())) {
    if (SESSION_MARKERS.has(key)) return rejected('session-marker-not-allowed');
    if (!SEARCH_KEYS.has(key)) return rejected('unsupported-query');
    const all = params.getAll(key);
    if (all.length !== 1) return rejected('duplicate-query');
    values.set(key, all[0]);
  }
  if (values.has('keyword') && values.has('area')) return rejected('duplicate-query');
  return values;
}

function validText(value: string, maxLength: number): boolean {
  return value.length > 0 && value.length <= maxLength && value === value.trim() && !/[\u0000-\u001f\u007f]/.test(value);
}

function validNumber(value: string): boolean {
  if (!/^(?:\d+|\d*\.\d+)$/.test(value)) return false;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0;
}

function propertySearch(url: URL): WebsiteUrlNormalization {
  const parsed = singleValues(url.searchParams);
  if (!(parsed instanceof Map)) return parsed;
  const params: Record<string, string> = {};
  for (const [key, value] of parsed) {
    if (!value) return rejected('invalid-query');
    switch (key) {
      case 'purpose':
        if (value !== 'Sale' && value !== 'Rent') return rejected('invalid-query');
        break;
      case 'propertyType':
        if (!PROPERTY_TYPES.has(value)) return rejected('invalid-query');
        break;
      case 'areaUnit':
        if (!AREA_UNITS.has(value)) return rejected('invalid-query');
        break;
      case 'sortBy':
        if (!SORTS.has(value)) return rejected('invalid-query');
        break;
      case 'feature':
        if (!FEATURES.has(value)) return rejected('invalid-query');
        break;
      case 'city':
      case 'keyword':
      case 'area':
        if (!validText(value, 100)) return rejected('invalid-query');
        break;
      case 'minPrice':
      case 'maxPrice':
      case 'minArea':
      case 'maxArea':
        if (!validNumber(value)) return rejected('invalid-query');
        break;
      case 'bedrooms':
        if (!/^[1-5]$/.test(value)) return rejected('invalid-query');
        break;
      case 'page':
        if (!/^[1-9]\d*$/.test(value)) return rejected('invalid-query');
        break;
      case 'limit':
        // Website-generated search URLs carry the native fixed page size.
        if (value !== '20') return rejected('invalid-query');
        continue;
    }
    params[key] = value;
  }
  return Object.keys(params).length
    ? native('properties', { pathname: '/properties', params } as Href)
    : native('properties', '/properties' as Href);
}

function agencyProfile(url: URL, slug: string, options: WebsiteUrlNormalizationOptions): WebsiteUrlNormalization {
  if (slug.length > 80 || !WEBSITE_SLUG.test(slug)) return rejected('invalid-slug');
  if (!options.agencyNames) return browser(url, 'agency-resolution-required');
  const uniqueNames = new Map<string, string>();
  for (const candidate of options.agencyNames) {
    const name = candidate.trim().replace(/\s+/g, ' ');
    if (name && !uniqueNames.has(name.toLowerCase())) uniqueNames.set(name.toLowerCase(), name);
  }
  const matches = [...uniqueNames.values()].filter((name) => websiteSlugify(name) === slug);
  if (!matches.length) return browser(url, 'agency-not-found');
  if (matches.length !== 1) return browser(url, 'agency-slug-ambiguous');
  return native('agency', agencyHref(matches[0]));
}

/**
 * Pure website URL -> existing native route normalization. It does not execute
 * navigation, restore authentication, create session markers, or persist state.
 */
export function normalizeWebsiteUrl(input: string, options: WebsiteUrlNormalizationOptions = {}): WebsiteUrlNormalization {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return rejected('malformed-url');
  }
  if (url.protocol !== 'https:') return rejected('unsupported-scheme');
  if (url.username || url.password) return rejected('credentials-not-allowed');
  if (!(APPROVED_WEBSITE_ORIGINS as readonly string[]).includes(url.origin)) return rejected('unapproved-origin');
  if (hasMalformedEncoding(url.pathname) || hasMalformedEncoding(url.search.slice(1)) || hasMalformedEncoding(url.hash.slice(1))) {
    return rejected('malformed-encoding');
  }
  for (const key of url.searchParams.keys()) {
    if (SESSION_MARKERS.has(key)) return rejected('session-marker-not-allowed');
  }

  const segments = decodedSegments(url);
  if (!segments) return rejected('invalid-path');
  const path = `/${segments.join('/')}`;

  if (path === '/shared-location') return browser(url, 'browser-only');
  if (!['property', 'properties', 'agents', 'agencies', 'projects'].includes(segments[0] ?? '')) {
    return browser(url, 'unsupported-destination');
  }
  if (url.hash) return rejected('fragment-not-allowed');

  if (segments[0] === 'property') {
    if (segments.length !== 2) return rejected('invalid-path');
    if (url.search) return rejected('unexpected-query');
    const parsed = recordId(segments[1], true);
    return parsed ? native('property', propertyHref(parsed.id)) : rejected('invalid-identifier');
  }

  if (segments[0] === 'agents') {
    if (segments.length === 1) return url.search ? rejected('unexpected-query') : native('agents', '/agents' as Href);
    if (segments.length !== 2) return rejected('invalid-path');
    if (url.search) return rejected('unexpected-query');
    const parsed = recordId(segments[1], false);
    return parsed ? native('agent', agentHref(parsed.id)) : rejected('invalid-identifier');
  }

  if (segments[0] === 'agencies') {
    if (segments.length === 1) {
      if (url.searchParams.has('name')) return browser(url, 'agency-name-url');
      return url.search ? rejected('unexpected-query') : native('agencies', agenciesHref());
    }
    if (segments.length !== 2) return rejected('invalid-path');
    if (url.search) return rejected('unexpected-query');
    return agencyProfile(url, segments[1], options);
  }

  if (segments[0] === 'projects') {
    if (segments.length === 1) return url.search ? rejected('unexpected-query') : native('projects', projectsHref());
    if (segments.length !== 2) return rejected('invalid-path');
    if (url.search) return rejected('unexpected-query');
    const slug = segments[1];
    return slug.length <= 160 && PROJECT_SLUG.test(slug)
      ? native('project', projectHref(slug))
      : rejected('invalid-slug');
  }

  if (segments.length === 1 && segments[0] === 'properties') {
    return propertySearch(url);
  }

  return browser(url, 'unsupported-destination');
}
