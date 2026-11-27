import Constants from 'expo-constants';
import testApiBases from '../../test-api-policy.json';

/**
 * Runtime configuration. EXPO_PUBLIC_* values are compiled into the app and are
 * visible to anyone with the APK: never put secrets here.
 *
 * EXPO_PUBLIC_API_BASE_URL must be the absolute backend API base including the
 * /api/v1 prefix, e.g. https://<backend-domain>/api/v1 (production) or
 * http://10.0.2.2:5100/api/v1 (Android emulator → backend on this computer).
 */
function resolveApiBaseUrl(): string {
  const value = process.env.EXPO_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, '') ?? '';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must be an absolute URL ending in /api/v1.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.search || url.hash || url.pathname !== '/api/v1') {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must be a credential-free HTTP(S) URL ending in /api/v1.');
  }
  const localDevelopment = __DEV__ && !Constants.expoConfig?.extra?.mobileTestProfile &&
    ['10.0.2.2', 'localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol === 'http:' && !localDevelopment && !isAllowedLocalTestHttp(value)) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must use HTTPS in release builds.');
  }
  return value;
}

/**
 * Release HTTP requires both build-time test-profile identity and its exact
 * approved URL. A flag inherited by a production build cannot enable HTTP.
 */
function isAllowedLocalTestHttp(value: string): boolean {
  if (process.env.EXPO_PUBLIC_ALLOW_LOCAL_HTTP_API !== '1') return false;
  const profile: unknown = Constants.expoConfig?.extra?.mobileTestProfile;
  return typeof profile === 'string' && Object.hasOwn(testApiBases, profile) &&
    value === testApiBases[profile as keyof typeof testApiBases];
}

export const API_BASE_URL = resolveApiBaseUrl();
/** Origin of the API (scheme + host + port), used to resolve relative media paths. */
export const API_ORIGIN = new URL(API_BASE_URL).origin;
