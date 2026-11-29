import { randomUUID } from 'node:crypto';
import { AppError } from '@/shared/errors';
import { createLogger } from '@/shared/logger';
import { assertContentType, assertSameOrigin, MUTATING, type BodyKind } from './origin-check';
import { errorResponse } from './responses';

/**
 * Route wrapper shared by every API handler (plan T033, T035): request ID, same-origin and content-type
 * checks for mutating methods, and mapping of typed errors to the standard error body. Unknown errors
 * become a generic 500 and are logged without details that could contain secrets.
 */
export interface RouteContext {
  requestId: string;
  params: Record<string, string>;
}

type NextParams = Record<string, string> | Promise<Record<string, string>> | undefined;

const logger = createLogger();

export function handle(
  fn: (req: Request, ctx: RouteContext) => Promise<Response>,
  opts: { body?: BodyKind[] } = {},
) {
  return async (req: Request, routeCtx?: { params?: NextParams }): Promise<Response> => {
    const requestId = randomUUID();
    try {
      assertSameOrigin(req);
      if (MUTATING.has(req.method)) assertContentType(req, opts.body ?? ['json']);
      const params = routeCtx?.params ? await routeCtx.params : {};
      const res = await fn(req, { requestId, params });
      if (!res.headers.has('X-Request-Id')) res.headers.set('X-Request-Id', requestId);
      return res;
    } catch (e) {
      if (e instanceof AppError) return errorResponse(e, requestId);
      logger.error('unhandled_error', { requestId, type: e instanceof Error ? e.name : 'unknown' });
      return errorResponse(new AppError('internal', 'Something went wrong. Please try again.'), requestId);
    }
  };
}
