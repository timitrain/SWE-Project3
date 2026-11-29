import { AppError, forbidden } from '@/shared/errors';

/**
 * CSRF defence for mutating requests (plan T035, research R-03): the Origin must match the request's own
 * origin (or, for non-browser clients that send neither Origin nor Sec-Fetch-Site, be absent), and a body
 * must be JSON or multipart.
 */
export const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function expectedOrigin(req: Request): string {
  const url = new URL(req.url);
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? url.host;
  const proto = req.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '');
  return `${proto}://${host}`;
}

export function assertSameOrigin(req: Request): void {
  if (!MUTATING.has(req.method)) return;
  const origin = req.headers.get('origin');
  const site = req.headers.get('sec-fetch-site');
  if (origin) {
    const wanted = expectedOrigin(req);
    const reqOrigin = new URL(req.url).origin;
    if (origin !== wanted && origin !== reqOrigin) throw forbidden('Cross-origin requests are not allowed.');
    return;
  }
  if (site && site !== 'same-origin' && site !== 'none') throw forbidden('Cross-origin requests are not allowed.');
}

export type BodyKind = 'json' | 'multipart' | 'none';

export function assertContentType(req: Request, allowed: BodyKind[]): void {
  if (!MUTATING.has(req.method)) return;
  const ct = (req.headers.get('content-type') ?? '').toLowerCase();
  const hasBody = ct !== '' || (req.headers.get('content-length') ?? '0') !== '0';
  if (!hasBody) {
    if (allowed.includes('none')) return;
    throw new AppError('unsupported_media', 'Send the request as JSON or a form upload.');
  }
  const kind: BodyKind = ct.startsWith('application/json') ? 'json' : ct.startsWith('multipart/form-data') ? 'multipart' : 'none';
  if (kind === 'none' || !allowed.includes(kind)) {
    throw new AppError('unsupported_media', 'Unsupported content type.');
  }
}
