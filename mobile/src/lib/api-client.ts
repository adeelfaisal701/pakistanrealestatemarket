import { marketplaceDisplayData } from './marketplace-label';
import { CanceledError, create, isAxiosError, type AxiosInstance, type AxiosRequestConfig } from 'axios';
import { API_BASE_URL, API_ORIGIN } from '@/config/env';
import { normalizeLoopbackImageUrls, resolveMediaUrl } from '@/lib/media-url';
import { getToken } from '@/lib/secure-storage';

/** Backend response envelope (backend TransformInterceptor / HttpExceptionFilter). */
export interface ApiEnvelope<T> {
  success: boolean;
  statusCode: number;
  data: T;
  meta?: unknown;
  message?: string;
}

/**
 * Same behaviour as the website's apiClient (frontend/src/lib/api-client.ts):
 * JSON, 15 s timeout, bearer token from the stored session. The base URL is
 * absolute because a native app has no same-origin proxy.
 */
export const apiClient: AxiosInstance = create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

/**
 * React Native's networking layer reports an XHR timeout as a generic network
 * error instead of axios's ECONNABORTED, so request start times are kept to
 * recognise timeouts and show the same message as the website.
 */
const requestStartedAt = new WeakMap<object, number>();
const requestSessions = new WeakMap<object, number>();
let readSessionGeneration = () => 0;

/** Client-only metadata; never an HTTP header or persisted credential. */
export interface SessionRequestConfig extends AxiosRequestConfig {
  sessionGeneration?: number;
  /** Used only by POST /auth/logout after local credentials have been retired. */
  logoutAccessToken?: string;
}

apiClient.interceptors.request.use(async (config) => {
  const logoutToken = config.url === '/auth/logout'
    ? (config as SessionRequestConfig).logoutAccessToken
    : undefined;
  if (logoutToken) {
    config.headers.Authorization = `Bearer ${logoutToken}`;
    requestStartedAt.set(config, Date.now());
    return config;
  }
  const generation = (config as SessionRequestConfig).sessionGeneration ?? readSessionGeneration();
  if (generation !== readSessionGeneration()) throw new CanceledError('The session request was cancelled.');
  const token = await getToken();
  // The secure read may finish after logout, restoration, or a newer login.
  if (generation !== readSessionGeneration()) throw new CanceledError('The session request was cancelled.');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
    requestSessions.set(config, generation);
  }
  requestStartedAt.set(config, Date.now());
  return config;
});

function isTimeout(error: { code?: string; config?: { timeout?: number } & object; response?: unknown }): boolean {
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') return true;
  const startedAt = error.config ? requestStartedAt.get(error.config) : undefined;
  const timeout = error.config?.timeout ?? 0;
  return !error.response && timeout > 0 && startedAt !== undefined && Date.now() - startedAt >= timeout - 250;
}

/**
 * Called when an authenticated request gets HTTP 401. As on the website, a
 * 401 from one endpoint can be endpoint-specific, so the session layer
 * re-verifies with GET /users/profile before clearing anything. Requests are
 * never retried automatically.
 */
let unauthorizedHandler: ((url: string, generation: number) => void) | null = null;
export function setUnauthorizedHandler(handler: ((url: string, generation: number) => void) | null, generation = () => 0) {
  unauthorizedHandler = handler;
  readSessionGeneration = generation;
}

apiClient.interceptors.response.use(
  (response) => {
    // Same as the website's response interceptor: loopback/private-network
    // property-image URLs in any response become relative paths.
    normalizeLoopbackImageUrls(response.data);
    if (response.config?.method === 'get') response.data = marketplaceDisplayData(response.data);
    return response;
  },
  (error) => {
    if (isAxiosError(error) && error.response?.status === 401) {
      const url = error.config?.url ?? '';
      const authenticated = Boolean(error.config?.headers?.Authorization);
      const generation = error.config ? requestSessions.get(error.config) : undefined;
      if (authenticated && generation !== undefined && generation === readSessionGeneration() && !url.startsWith('/auth/')) {
        unauthorizedHandler?.(url, generation);
      }
    }
    return Promise.reject(error);
  },
);

/** Unwraps `{ data }` from the envelope, as the website's helpers do. */
export const unwrap = <T>(request: Promise<{ data: ApiEnvelope<T> }>) => request.then((response) => response.data.data);

/**
 * The backend returns media as relative API paths (e.g. /api/v1/properties/images/x.jpg)
 * that the website resolves against its own origin. Native code must use the API origin.
 * See resolveMediaUrl for normalisation and the values that are rejected.
 */
export function mediaUrl(value: string | null | undefined): string | undefined {
  return resolveMediaUrl(value, API_ORIGIN);
}

/** Same messages as the website's getApiErrorMessage. */
export function getApiErrorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    const status = error.response?.status;
    const body = error.response?.data as { message?: string | string[] } | undefined;
    if (Array.isArray(body?.message)) {
      const message = body.message.filter((item) => typeof item === 'string' && item.trim()).join(', ');
      if (message) return message;
    }
    if (typeof body?.message === 'string' && body.message.trim()) return body.message;
    if (status === 401) return 'Authentication is required. Please sign in and try again.';
    if (status === 403) return 'Your account does not have permission to do this.';
    if (status === 404) return 'The requested content could not be found.';
    if (status === 429) return 'Too many requests. Please wait and try again.';
    if (status && status >= 500) return `The server could not complete the request (HTTP ${status}). Please try again.`;
    if (status) return `The request failed (HTTP ${status}).`;
    if (error.code === 'ERR_CANCELED') return 'The request was cancelled.';
    if (isTimeout(error)) return 'The server took too long to respond. Please try again.';
    if (error.code === 'ERR_NETWORK' || error.request) {
      return `No response from ${error.config?.baseURL === API_BASE_URL ? API_ORIGIN : 'the API server'}. Check that the address is reachable from this device.`;
    }
    return error.message;
  }
  return error instanceof Error ? error.message : 'An unexpected error occurred.';
}

export default apiClient;
