/** Builds Request objects for calling route handlers directly (plan T047). */
export const ORIGIN = 'http://localhost:3000';

interface Opts {
  cookie?: string | null;
  headers?: Record<string, string>;
  origin?: string | null;
}

function baseHeaders(opts: Opts, contentType?: string): Headers {
  const h = new Headers(opts.headers ?? {});
  if (opts.origin !== null) h.set('Origin', opts.origin ?? ORIGIN);
  if (opts.cookie) h.set('Cookie', opts.cookie);
  if (contentType) h.set('Content-Type', contentType);
  h.set('Host', 'localhost:3000');
  return h;
}

export function getRequest(path: string, opts: Opts = {}): Request {
  const h = baseHeaders(opts);
  h.delete('Origin'); // GET requests carry no Origin in tests unless asked
  if (opts.origin) h.set('Origin', opts.origin);
  return new Request(ORIGIN + path, { method: 'GET', headers: h });
}

export function jsonRequest(method: string, path: string, body?: unknown, opts: Opts = {}): Request {
  const h = baseHeaders(opts, body === undefined ? undefined : 'application/json');
  return new Request(ORIGIN + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
}

export function formRequest(method: string, path: string, form: FormData, opts: Opts = {}): Request {
  const h = baseHeaders(opts);
  return new Request(ORIGIN + path, { method, headers: h, body: form });
}

export function params<T extends Record<string, string>>(p: T): { params: Promise<T> } {
  return { params: Promise.resolve(p) };
}

/** Extracts the session cookie ("pf_session=...") from a response, or null. */
export function sessionCookieFrom(res: Response): string | null {
  const set = res.headers.get('set-cookie');
  if (!set) return null;
  const m = /pf_session=([^;]*)/.exec(set);
  return m && m[1] ? `pf_session=${m[1]}` : null;
}

export async function body<T = Record<string, unknown>>(res: Response): Promise<T> {
  return (await res.json()) as T;
}
