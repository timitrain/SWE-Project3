import { getContainer } from '@/composition/container';
import { handle } from '@/interface/http/route';
import { jsonResponse } from '@/interface/http/responses';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/auth/session: the caller's role (anonymous when not logged in). */
export const GET = handle(async (req, { requestId }) => {
  const c = await getContainer();
  const account = await c.guards.session(req);
  return jsonResponse({ role: account ? account.role : 'anonymous' }, requestId);
});
