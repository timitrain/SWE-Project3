import { getContainer } from '@/composition/container';
import { listingSaveSchema } from '@/interface/http/listing-schemas';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { catalogIdSchema, parseJson, parseWith } from '@/interface/http/validate';
import { noPharmacy } from '@/shared/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * PUT /api/pharmacy/listings/{catalogId}: manual save of one listing (staff only). The pharmacy comes from
 * the session; no pharmacy ID is accepted anywhere in the request.
 */
export const PUT = handle(async (req, { requestId, params }) => {
  const c = await getContainer();
  const { scope } = await c.guards.requireStaff(req);
  if (!scope) throw noPharmacy();
  const catalogId = parseWith(catalogIdSchema, params.catalogId ?? '');
  const body = await parseJson(req, listingSaveSchema);
  return jsonResponse(await c.listings.save(scope, catalogId, body), requestId);
});
