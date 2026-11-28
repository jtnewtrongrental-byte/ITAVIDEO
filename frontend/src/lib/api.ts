import { apiBase, boot } from './config';

let csrfToken = boot.csrf;

export class ApiError extends Error {
  status: number;
  code: string;
  details: Record<string, unknown> | null;

  constructor(message: string, status = 500, code = 'error', details: Record<string, unknown> | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function setCsrf(token: string | undefined | null) {
  if (token) csrfToken = token;
}

export function getCsrf() {
  return csrfToken;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  rawBody?: BodyInit | null;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  formData?: FormData;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = { Accept: 'application/json', ...(options.headers ?? {}) };
  if (!['GET', 'HEAD'].includes(method) && csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }
  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.rawBody !== undefined) {
    body = options.rawBody ?? undefined;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  const url = `${apiBase()}${path.startsWith('/') ? path : `/${path}`}`;
  const response = await fetch(url, {
    method,
    headers,
    body,
    credentials: 'include',
    signal: options.signal,
  });
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: { message: text } };
    }
  }
  const payload = (data ?? {}) as Record<string, unknown>;
  if (payload.csrf && typeof payload.csrf === 'string') {
    csrfToken = payload.csrf;
  }
  if (!response.ok) {
    const error = (payload.error ?? {}) as { code?: string; message?: string; details?: Record<string, unknown> };
    throw new ApiError(error.message || `Request failed (${response.status})`, response.status, error.code || 'error', error.details || null);
  }
  return payload as T;
}

export async function bootstrapSession() {
  const data = await api<{
    authenticated: boolean;
    user: import('../types').User | null;
    csrf: string;
    config: import('../types').PublicConfig;
  }>('/auth/me');
  if (data.csrf) setCsrf(data.csrf);
  return data;
}
