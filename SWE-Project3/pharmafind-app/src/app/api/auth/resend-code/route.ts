import { getContainer } from '@/composition/container';
import { handle } from '@/interface/http/route';
import { clientIp } from '@/interface/http/rate-limiter';
import { emptyResponse } from '@/interface/http/responses';
import { parseJson } from '@/interface/http/validate';
import { resendSchema } from '@/shared/schemas/credentials';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/auth/resend-code: send a fresh code; older codes stop working (FR-005, FR-028). */
export const POST = handle(async (req, { requestId }) => {
  const c = await getContainer();
  const input = await parseJson(req, resendSchema);
  await c.auth.resendCode({ ...input, ip: clientIp(req) });
  return emptyResponse(requestId, 202);
});
