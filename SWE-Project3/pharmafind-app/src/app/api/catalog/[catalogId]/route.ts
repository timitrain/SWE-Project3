import { getContainer } from '@/composition/container';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { catalogIdSchema, parseWith } from '@/interface/http/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/catalog/{catalogId}: one catalog product (read-only; logged-in staff only). */
export const GET = handle(async (req, { requestId, params }) => {
  const c = await getContainer();
  await c.guards.requireStaff(req);
  const catalogId = parseWith(catalogIdSchema, params.catalogId ?? '');
  return jsonResponse(await c.catalogService.get(catalogId), requestId);
});
