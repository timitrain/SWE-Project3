import { getContainer } from '@/composition/container';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { noPharmacy } from '@/shared/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/pharmacy/dashboard: last successful update, freshness, feed attempt and latest imports (staff only). */
export const GET = handle(async (req, { requestId }) => {
  const c = await getContainer();
  const { scope } = await c.guards.requireStaff(req);
  if (!scope) throw noPharmacy();
  return jsonResponse(await c.dashboard.dashboard(scope), requestId);
});
