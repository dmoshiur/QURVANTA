/**
 * Typed API Client for QURVANTA.
 * Uses relative `/api` URLs on the web (proxied by Vite dev server, Express static server,
 * Cloudflare Tunnel, and Arena preview proxies) so browser code NEVER hits localhost.
 * On Tauri Android/Desktop, honors `VITE_API_BASE_URL` or user-configured server URL.
 */

const TOKEN_STORAGE_KEY = 'qurvanta_session_token';
const CUSTOM_API_KEY = 'qurvanta_api_base_url';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage restriction
  }
}

export function getApiBaseUrl(): string {
  const envUrl = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;
  try {
    const custom = (localStorage.getItem(CUSTOM_API_KEY) || '').trim().replace(/\/+$/, '');
    if (custom) return custom;
  } catch {
    // ignore
  }
  return '';
}

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = getApiBaseUrl();
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalized}`;
}

export class ApiClientError extends Error {
  status: number;
  code: string;
  details?: unknown;
  isNetworkError: boolean;

  constructor(status: number, code: string, message: string, details?: unknown, isNetworkError = false) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.isNetworkError = isNetworkError;
  }
}

let tokenProvider: (() => Promise<string | null>) | null = null;

export function registerTokenProvider(fn: () => Promise<string | null>) {
  tokenProvider = fn;
}

async function resolveAuthHeader(): Promise<string | null> {
  if (tokenProvider) {
    const t = await tokenProvider().catch(() => null);
    if (t) return t;
  }
  return getStoredToken();
}

export async function apiRequest<T = unknown>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    isFormData?: boolean;
    headers?: Record<string, string>;
    signal?: AbortSignal;
    skipAuth?: boolean;
  } = {},
): Promise<T> {
  const url = resolveApiUrl(path);
  const headers: Record<string, string> = { ...(options.headers || {}) };

  if (!options.skipAuth) {
    const token = await resolveAuthHeader();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let bodyPayload: BodyInit | undefined;
  if (options.body !== undefined) {
    if (options.isFormData && options.body instanceof FormData) {
      bodyPayload = options.body;
    } else {
      headers['Content-Type'] = 'application/json';
      bodyPayload = JSON.stringify(options.body);
    }
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: bodyPayload,
      signal: options.signal,
    });
  } catch (err) {
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Unable to reach server. Changes can be saved offline and synced automatically.',
      err,
      true,
    );
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => ({}))
    : await res.text().catch(() => '');

  if (!res.ok) {
    const errBody = (data && typeof data === 'object' ? (data as { error?: { code?: string; message?: string; details?: unknown } }).error : null);
    throw new ApiClientError(
      res.status,
      errBody?.code || `HTTP_${res.status}`,
      errBody?.message || `Request failed with status ${res.status}`,
      errBody?.details,
    );
  }

  return data as T;
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => apiRequest<T>(path, { method: 'GET', signal }),
  post: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'POST', body }),
  put: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PATCH', body }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: 'DELETE' }),
  upload: <T>(path: string, formData: FormData) =>
    apiRequest<T>(path, { method: 'POST', body: formData, isFormData: true }),
};
