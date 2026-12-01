/**
 * Typed fetch wrapper for `/api/*` (plan T043). The only way pages reach the backend (L1 to L2 is a real
 * HTTP boundary, research R-01). Maps the standard error body to ApiError.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  readonly retryAfterSeconds: number | null;

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}, retryAfterSeconds: number | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  json?: unknown;
  form?: FormData;
  signal?: AbortSignal;
}

export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (opts.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.json);
  } else if (opts.form) {
    body = opts.form;
  }
  let res: Response;
  try {
    res = await fetch(path, { method: opts.method ?? 'GET', headers, body, credentials: 'same-origin', signal: opts.signal, cache: 'no-store' });
  } catch {
    throw new ApiError(0, 'network', 'You appear to be offline or the server could not be reached. Check your connection and try again.');
  }
  if (res.status === 204) return undefined as T;
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // non-JSON body
  }
  if (res.status === 413 && data === null) {
    // The hosting platform stops a body over about 4.5 MB before it reaches the app (research R-05).
    throw new ApiError(413, 'file_too_large', 'The file is larger than 4 MB. Nothing was saved. Split it into smaller files.');
  }
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string; fields?: Record<string, string> } } | null)?.error;
    const retry = res.headers.get('Retry-After');
    throw new ApiError(res.status, e?.code ?? 'error', e?.message ?? 'Something went wrong. Please try again.', e?.fields ?? {}, retry ? Number(retry) : null);
  }
  return data as T;
}

export interface SessionInfo {
  role: 'anonymous' | 'staff' | 'admin';
}

export const getSession = () => api<SessionInfo>('/api/auth/session');
