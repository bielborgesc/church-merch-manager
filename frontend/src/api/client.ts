import type { ApiErrorBody, AuthResponse } from './types';

export const API_BASE_URL = import.meta.env.VITE_API_URL ?? '';

/**
 * Files the API serves (the campaign logo) come as paths such as "/api/files/…".
 * When the API runs on another address (VITE_API_URL), they must point there too.
 */
export function apiFileUrl(url: string): string {
  return url.startsWith('/api/') ? `${API_BASE_URL}${url}` : url;
}

/** Error with the contract's code, ready-to-show message and field errors. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  readonly details: unknown;

  constructor(status: number, body: ApiErrorBody['error']) {
    super(body.message);
    this.status = status;
    this.code = body.code;
    this.fields = body.fields ?? {};
    this.details = body.details;
  }
}

const OFFLINE_ERROR = { code: 'NETWORK_ERROR', message: 'Sem conexão. Confira a internet e tente de novo.' };

// The access token lives only in memory; a reload gets a new one from the refresh cookie.
let accessToken: string | null = null;
let onSessionLost: () => void = () => {};
let refreshInFlight: Promise<AuthResponse> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function onSessionExpired(handler: () => void) {
  onSessionLost = handler;
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'merchly');
  // FormData sets its own multipart boundary; JSON bodies are strings.
  if (typeof init.body === 'string') headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  try {
    return await fetch(`${API_BASE_URL}/api${path}`, { ...init, headers, credentials: 'include' });
  } catch {
    throw new ApiError(0, OFFLINE_ERROR);
  }
}

async function readError(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
  return new ApiError(
    response.status,
    body?.error ?? { code: 'UNEXPECTED', message: 'Algo deu errado. Tente de novo em instantes.' },
  );
}

async function requestRefresh(): Promise<AuthResponse> {
  const response = await send('/auth/refresh', { method: 'POST' });
  if (!response.ok) throw await readError(response);
  return (await response.json()) as AuthResponse;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Two tabs refreshing together race for the same cookie: the server rotates it for the
 * winner and answers 401 to the loser, without clearing it. By then the winner's new
 * cookie is already in the browser, so the loser waits a little and tries once more
 * before giving up on the session.
 */
async function refreshWithRetry(): Promise<AuthResponse> {
  try {
    return await requestRefresh();
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    await wait(300 + Math.random() * 500);
    return requestRefresh();
  }
}

/** Only one tab refreshes at a time where the browser supports Web Locks; the retry covers the rest. */
function oneTabAtATime<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request('merchly-refresh', task);
  return task();
}

/**
 * Refreshes the session once per tab, even when several requests hit 401 at the same
 * time: the startup check and every retried call share the same promise.
 */
export function refreshSession(): Promise<AuthResponse> {
  refreshInFlight ??= oneTabAtATime(refreshWithRetry)
    .then((session) => {
      accessToken = session.accessToken;
      return session;
    })
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

const RETRYABLE_AUTH_CODES = ['UNAUTHENTICATED', 'SESSION_EXPIRED'];

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Same key on a resend of the same form: the server answers the first result instead of saving twice. */
  idempotencyKey?: string;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, idempotencyKey } = options;
  const init: RequestInit = {
    method: options.method ?? 'GET',
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  };

  let response = await send(path, init);

  if (response.status === 401 && !path.startsWith('/auth/')) {
    const error = await readError(response);
    if (!RETRYABLE_AUTH_CODES.includes(error.code)) throw error;
    try {
      await refreshSession();
    } catch (refreshError) {
      onSessionLost();
      throw refreshError;
    }
    response = await send(path, init);
  }

  if (!response.ok) throw await readError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function toQuery(params: Record<string, string | number | boolean | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}
