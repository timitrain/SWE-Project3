import { getContainer } from '@/composition/container';
import { handle } from '@/interface/http/route';
import { clientIp } from '@/interface/http/rate-limiter';
import { jsonResponse } from '@/interface/http/responses';
import { parseJson } from '@/interface/http/validate';
import { credentialsSchema } from '@/shared/schemas/credentials';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/auth/signup: create a staff account and email a confirmation code (FR-001, FR-002). */
export const POST = handle(async (req, { requestId }) => {
  const c = await getContainer();
  const input = await parseJson(req, credentialsSchema);
  await c.auth.signup({ ...input, ip: clientIp(req) });
  return jsonResponse({ status: 'code_sent' }, requestId, { status: 201 });
});
