import { getContainer } from '@/composition/container';
import { handle } from '@/interface/http/route';
import { clientIp } from '@/interface/http/rate-limiter';
import { emptyResponse } from '@/interface/http/responses';
import { parseJson } from '@/interface/http/validate';
import { emailCodeSchema } from '@/shared/schemas/credentials';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/auth/confirm-email: confirm the email with the emailed code (FR-002, FR-005). */
export const POST = handle(async (req, { requestId }) => {
  const c = await getContainer();
  const input = await parseJson(req, emailCodeSchema);
  await c.auth.confirmEmail({ ...input, ip: clientIp(req) });
  return emptyResponse(requestId, 200);
});
