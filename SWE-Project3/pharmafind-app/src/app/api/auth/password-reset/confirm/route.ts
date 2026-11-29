import { getContainer } from '@/composition/container';
import { handle } from '@/interface/http/route';
import { clientIp } from '@/interface/http/rate-limiter';
import { emptyResponse } from '@/interface/http/responses';
import { parseJson } from '@/interface/http/validate';
import { resetConfirmSchema } from '@/shared/schemas/credentials';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/auth/password-reset/confirm: set a new password with the code (FR-004). */
export const POST = handle(async (req, { requestId }) => {
  const c = await getContainer();
  const input = await parseJson(req, resetConfirmSchema);
  await c.auth.confirmPasswordReset({ ...input, ip: clientIp(req) });
  return emptyResponse(requestId, 200);
});
