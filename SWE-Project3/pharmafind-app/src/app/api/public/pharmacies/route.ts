import { getContainer } from '@/composition/container';
import { handle } from '@/interface/http/route';
import { jsonResponse } from '@/interface/http/responses';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/public/pharmacies: verified pharmacies only, no login (FR-023, FR-023a, FR-024). Cached for at
 * most 30 seconds so status changes show within 1 to 2 minutes (SC-008). Foundation for feature 003 search.
 */
export const GET = handle(async (_req, { requestId }) => {
  const c = await getContainer();
  const pharmacies = await c.visibility.listVerified();
  return jsonResponse({ pharmacies }, requestId, { headers: { 'Cache-Control': 'public, s-maxage=30, max-age=0' } });
});
