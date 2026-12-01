import { getContainer } from '@/composition/container';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { catalogQuerySchema, parseQuery } from '@/interface/http/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/catalog?q=&cursor=: search the product catalog (read-only; logged-in staff only, FR-033). */
export const GET = handle(async (req, { requestId }) => {
  const c = await getContainer();
  await c.guards.requireStaff(req);
  const { q, cursor } = parseQuery(req, catalogQuerySchema, ['q', 'cursor']);
  return jsonResponse(await c.catalogService.search(q, cursor), requestId);
});
