import { getContainer } from '@/composition/container';
import { limitPublic } from '@/interface/http/public-limits';
import { detailsSchema, pharmacyIdParam } from '@/interface/http/public-schemas';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { parseJson, parseWith } from '@/interface/http/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/public/pharmacies/{pharmacyId}: one verified pharmacy with every matching in-stock presentation. The
 * pharmacy ID is a public identifier that resolves only to verified pharmacies: an unverified or missing pharmacy
 * is the same 404. No login, no cookie.
 */
export const POST = handle(async (req, { requestId, params }) => {
  const c = await getContainer();
  limitPublic(req, c, 'other');
  const pharmacyId = parseWith(pharmacyIdParam, params.pharmacyId ?? '');
  const body = await parseJson(req, detailsSchema);
  return jsonResponse(await c.details.details(pharmacyId, body), requestId);
});
