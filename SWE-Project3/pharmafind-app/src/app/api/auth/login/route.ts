import { getContainer } from '@/composition/container';
import { isSecureRequest, sessionCookieHeader } from '@/interface/access/session';
import { handle } from '@/interface/http/route';
import { clientIp } from '@/interface/http/rate-limiter';
import { jsonResponse } from '@/interface/http/responses';
import { parseJson } from '@/interface/http/validate';
import { loginSchema } from '@/shared/schemas/credentials';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/auth/login: log in (FR-003); one generic failure message. */
export const POST = handle(async (req, { requestId }) => {
  const c = await getContainer();
  const input = await parseJson(req, loginSchema);
  const { account, token, maxAgeSeconds } = await c.auth.login({ ...input, ip: clientIp(req) });
  return jsonResponse({ role: account.role }, requestId, {
    headers: { 'Set-Cookie': sessionCookieHeader(token, maxAgeSeconds, isSecureRequest(req)) },
  });
});
