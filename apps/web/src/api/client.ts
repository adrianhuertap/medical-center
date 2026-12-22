import type { ErrorCode, Problem } from '@mc/shared';
import { clearSession, getSession } from '../auth/session';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL.replace(/\/$/, '');

/** Fired on `window` when the API rejects the stored token; AuthProvider sends the user to log in. */
export const SESSION_EXPIRED_EVENT = 'mc:session-expired';

const LOGIN_PATH = '/api/auth/login';
const DEFAULT_TIMEOUT_MS = 10_000;

/** The API answered with an error (a problem details body with a stable `code`). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.detail ?? problem.title);
    this.name = 'ApiError';
    this.status = problem.status;
    this.code = problem.code;
    this.problem = problem;
  }
}

/** The request never got an answer: offline, DNS failure, CORS, connection reset. */
export class NetworkError extends Error {
  constructor() {
    super('The server could not be reached.');
    this.name = 'NetworkError';
  }
}

/** No answer within the time limit. The server may still have done the work. */
export class TimeoutError extends Error {
  constructor() {
    super('The server took too long to answer.');
    this.name = 'TimeoutError';
  }
}

export interface ApiFetchOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

function isProblem(value: unknown): value is Problem {
  return typeof value === 'object' && value !== null && 'code' in value && 'status' in value;
}

// Proxies and the hosting platform can answer with an HTML error page instead of problem
// details; those still become an ApiError so callers handle a single error shape.
async function readProblem(response: Response): Promise<Problem> {
  const body: unknown = await response.json().catch(() => null);

  if (isProblem(body)) return body;

  return {
    type: 'about:blank',
    title: response.statusText || 'Request failed',
    status: response.status,
    code: response.status >= 500 ? 'INTERNAL_ERROR' : 'VALIDATION_ERROR',
  };
}

/**
 * Calls the API and returns the parsed JSON body. Sends the session token when there is one,
 * encodes `body` as JSON, and gives up after `timeoutMs` (10 s by default).
 * Throws ApiError, NetworkError or TimeoutError; a caller's own abort is rethrown as is.
 */
export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { method = 'GET', body, headers = {}, timeoutMs = DEFAULT_TIMEOUT_MS, signal } = options;
  const token = getSession()?.token;

  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
  const combinedSignal = signal
    ? AbortSignal.any([signal, timeoutController.signal])
    : timeoutController.signal;

  try {
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
          ...(token && { Authorization: `Bearer ${token}` }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: combinedSignal,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      if (timeoutController.signal.aborted) throw new TimeoutError();
      throw new NetworkError();
    }

    if (!response.ok) {
      const problem = await readProblem(response);

      // A rejected token means the session is over (expired or tampered with). A failed
      // login is just wrong credentials, so it stays on the login form.
      if (response.status === 401 && token && path !== LOGIN_PATH) {
        clearSession();
        window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
      }

      throw new ApiError(problem);
    }

    if (response.status === 204) return undefined as T;

    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}
