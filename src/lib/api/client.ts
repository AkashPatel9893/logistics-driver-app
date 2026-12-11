import { FileSystemUploadType, uploadAsync } from 'expo-file-system/legacy';
import { fetch } from 'react-native-nitro-fetch';

import { getSessionVersion, getToken, setRefreshedToken } from '../auth/utils';
import { getSelectedLanguage } from '../i18n/language-store';
import { ApiError, httpError, toApiError } from './api-error';
import { API_BASE_URL, REQUEST_TIMEOUT_MS } from './config';
import { noteServerDate } from './server-clock';

export interface ApiRequestConfig {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Query string; undefined and null values are left out. */
  params?: Record<string, unknown>;
  /** JSON body. */
  data?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeout?: number;
}

// Tells the shared backend which user pool (customer or driver) a token belongs to.
const CLIENT_HEADERS = { Accept: 'application/json', 'X-Client-App': 'driver' } as const;

function buildUrl(url: string, params?: Record<string, unknown>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === null) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, String(item));
  }
  const qs = query.toString();
  return `${API_BASE_URL}${url}${qs ? `${url.includes('?') ? '&' : '?'}${qs}` : ''}`;
}

/** The envelope's `data` if there is one, else the whole payload. */
function unwrap<T>(payload: unknown): T {
  return (
    payload && typeof payload === 'object' && 'data' in payload
      ? (payload as { data: unknown }).data
      : payload
  ) as T;
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text; // Not JSON (e.g. a proxy error page).
  }
}

/** One HTTP call. Reads the token per call, so a new login is picked up at once. */
async function send<T>(config: ApiRequestConfig, accessToken = getToken()?.accessToken) {
  const method = config.method ?? 'GET';
  let res: Response;
  const sentAt = Date.now();
  try {
    res = await fetch(buildUrl(config.url, config.params), {
      method,
      headers: {
        ...CLIENT_HEADERS,
        'Accept-Language': getSelectedLanguage(),
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...config.headers,
      },
      body: config.data === undefined || method === 'GET' ? undefined : JSON.stringify(config.data),
      signal: config.signal,
      timeoutMs: config.timeout ?? REQUEST_TIMEOUT_MS,
    });
  } catch (error) {
    throw toApiError(error, config.signal);
  }
  noteServerDate(res.headers.get('date'), sentAt, Date.now());
  const payload = await readJson(res).catch((error) => {
    throw toApiError(error, config.signal);
  });
  if (!res.ok) throw httpError(res.status, payload);
  return unwrap<T>(payload);
}

let onUnauthorized: (() => void) | null = null;

/** Registered by the auth store: ends the session when the API returns 401. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

type TokenRefreshedListener = (token: { accessToken: string; refreshToken: string }) => void;
const tokenRefreshedListeners = new Set<TokenRefreshedListener>();

/** Notifies stores and live sockets whenever the access/refresh token pair rotates. */
export function onTokenRefreshed(listener: TokenRefreshedListener): () => void {
  tokenRefreshedListeners.add(listener);
  return () => tokenRefreshedListeners.delete(listener);
}

type RefreshResult =
  { status: 'ok'; accessToken: string } | { status: 'unauthorized' } | { status: 'transient' };

let refresh: { version: number; promise: Promise<RefreshResult> } | null = null;

async function refreshAccessToken(version: number): Promise<RefreshResult> {
  const currentToken = getToken();
  if (!currentToken?.refreshToken) return { status: 'unauthorized' };

  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: {
        ...CLIENT_HEADERS,
        'Accept-Language': getSelectedLanguage(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: currentToken.refreshToken }),
      timeoutMs: REQUEST_TIMEOUT_MS,
    });
    if (res.status === 401 || res.status === 403) return { status: 'unauthorized' };
    if (!res.ok) return { status: 'transient' };
    const data = unwrap<{ access_token?: string; refresh_token?: string } | null>(
      await readJson(res),
    );
    if (data?.access_token) {
      const newToken = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token ?? currentToken.refreshToken,
      };
      if (!setRefreshedToken(newToken, version)) return { status: 'transient' };
      tokenRefreshedListeners.forEach((listener) => listener(newToken));
      return { status: 'ok', accessToken: data.access_token };
    }
    return { status: 'transient' };
  } catch {
    // Network drop, DNS timeout, or offline tunnel — never wipe a valid refresh token.
    return { status: 'transient' };
  }
}

/** One refresh at a time: requests that need a new token while one is coming wait for it. */
function sharedRefresh(version: number): Promise<RefreshResult> {
  if (!refresh || refresh.version !== version) {
    const pending = refreshAccessToken(version);
    refresh = { version, promise: pending };
    void pending.finally(() => {
      if (refresh?.promise === pending) refresh = null;
    });
  }
  return refresh.promise;
}

/**
 * For connections that don't go through `request` (SSE offer stream, WebSockets): gets a new access
 * token after the server said the session was revoked or expired. Only signs out when `/auth/refresh`
 * explicitly rejects the refresh token (401/403), never on transient network errors.
 */
export async function renewSession(): Promise<string | null> {
  const version = getSessionVersion();
  const result = await sharedRefresh(version);
  if (result.status === 'unauthorized' && version === getSessionVersion()) onUnauthorized?.();
  return result.status === 'ok' ? result.accessToken : null;
}

/** Seconds until the JWT access token expires, or null if it can't be read. */
function secondsUntilExpiry(accessToken: string): number | null {
  try {
    const payload = accessToken.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    if (!payload) return null;
    const { exp } = JSON.parse(
      atob(payload.padEnd(payload.length + ((4 - (payload.length % 4)) % 4), '=')),
    );
    return typeof exp === 'number' ? exp - Date.now() / 1000 : null;
  } catch {
    return null;
  }
}

/**
 * Refreshes the access token before sending if it has (nearly) expired. Needed for uploads: the
 * server rejects an expired token before reading the photo and closes the connection, so the app
 * gets a network error ("Stream Closed") instead of a 401 and the usual refresh-on-401 never runs.
 * For other requests it saves the round trip of a 401.
 */
async function ensureFreshToken(version: number, url: string): Promise<void> {
  if (url.includes('/auth/')) return;
  const token = getToken();
  if (!token?.accessToken || !token.refreshToken) return;
  const left = secondsUntilExpiry(token.accessToken);
  if (left !== null && left < 30) await sharedRefresh(version);
}

/**
 * Sends a request and returns the envelope's `data`, or throws an ApiError.
 * Every endpoint function goes through this.
 */
export async function request<T>(config: ApiRequestConfig): Promise<T> {
  const version = getSessionVersion();
  await ensureFreshToken(version, config.url);
  try {
    return await send<T>(config);
  } catch (error) {
    const apiError = toApiError(error, config.signal);
    const isAuthEndpoint = /\/auth\/(login|otp|refresh)/.test(config.url);
    if (!apiError.isUnauthorized || isAuthEndpoint || version !== getSessionVersion()) {
      throw apiError;
    }

    // Expired session: get a new token once and retry; only log out on explicit auth rejection.
    const refreshResult = await sharedRefresh(version);
    if (version !== getSessionVersion()) throw apiError;
    if (refreshResult.status !== 'ok') {
      if (refreshResult.status === 'unauthorized') onUnauthorized?.();
      throw apiError;
    }
    try {
      return await send<T>(config, refreshResult.accessToken);
    } catch (retryError) {
      const normalized = toApiError(retryError, config.signal);
      if (normalized.isUnauthorized && version === getSessionVersion()) onUnauthorized?.();
      throw normalized;
    }
  }
}

export interface MultipartUpload {
  url: string;
  /** Local file URI of the photo. */
  fileUri: string;
  mimeType: string;
  fieldName?: string;
  /** Query string parameters. */
  params?: Record<string, string>;
  /** Extra text fields sent with the file. */
  fields?: Record<string, string>;
}

/**
 * Uploads a local file as multipart/form-data and returns the envelope's `data`, or throws an
 * ApiError. Same auth handling as `request` (refresh before an expired token, retry once on 401).
 *
 * Not fetch: on Android, React Native sends FormData files with chunked transfer encoding (no
 * Content-Length), and the backend drops chunked uploads ("Stream Closed", shown as no internet).
 * Expo's uploader sends the file with its length.
 */
export async function uploadMultipart<T>(upload: MultipartUpload): Promise<T> {
  const version = getSessionVersion();
  await ensureFreshToken(version, upload.url);
  const query = upload.params ? `?${new URLSearchParams(upload.params).toString()}` : '';

  const send = async (accessToken: string | undefined, attempt = 0): Promise<any> => {
    try {
      return await uploadAsync(`${API_BASE_URL}${upload.url}${query}`, upload.fileUri, {
        httpMethod: 'POST',
        uploadType: FileSystemUploadType.MULTIPART,
        fieldName: upload.fieldName ?? 'file',
        mimeType: upload.mimeType,
        parameters: upload.fields,
        headers: {
          ...CLIENT_HEADERS,
          'Accept-Language': getSelectedLanguage(),
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
      });
    } catch (error) {
      if (__DEV__) console.warn('[upload] failed', upload.url, error);
      // The first upload after the app starts sometimes drops its connection: try once more.
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 800));
        return send(accessToken, 1);
      }
      throw new ApiError('No internet connection.', 'network');
    }
  };

  let response = await send(getToken()?.accessToken);
  if (response.status === 401 && version === getSessionVersion()) {
    const refreshResult = await sharedRefresh(version);
    if (refreshResult.status === 'ok' && version === getSessionVersion()) {
      response = await send(refreshResult.accessToken);
      if (response.status === 401 && version === getSessionVersion()) onUnauthorized?.();
    } else if (refreshResult.status === 'unauthorized' && version === getSessionVersion()) {
      onUnauthorized?.();
    }
  }

  let payload: any = null;
  try {
    payload = response.body ? JSON.parse(response.body) : null;
  } catch {
    // Not JSON (e.g. a proxy error page).
  }
  if (response.status < 200 || response.status >= 300) throw httpError(response.status, payload);
  return (
    payload && typeof payload === 'object' && 'data' in payload ? payload.data : payload
  ) as T;
}
