import { clearSessionCookieHeader, isSecureRequest } from '@/interface/access/session';
import { handle } from '@/interface/http/route';
import { emptyResponse } from '@/interface/http/responses';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/auth/logout: end the session. */
export const POST = handle(
  async (req, { requestId }) => emptyResponse(requestId, 204, { 'Set-Cookie': clearSessionCookieHeader(isSecureRequest(req)) }),
  { body: ['none', 'json'] },
);
