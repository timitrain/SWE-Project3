import { getContainer } from '@/composition/container';
import { handle } from '@/interface/http/route';
import { clientIp } from '@/interface/http/rate-limiter';
import { emptyResponse } from '@/interface/http/responses';
import { parseJson } from '@/interface/http/validate';
import { resetRequestSchema } from '@/shared/schemas/credentials';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/auth/password-reset/request: email a reset code (FR-004); always 202. */
export const POST = handle(async (req, { requestId }) => {
  const c = await getContainer();
  const input = await parseJson(req, resetRequestSchema);
  await c.auth.requestPasswordReset({ ...input, ip: clientIp(req) });
  return emptyResponse(requestId, 202);
});
