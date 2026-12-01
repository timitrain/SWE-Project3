import { getContainer } from '@/composition/container';
import { limitPublic } from '@/interface/http/public-limits';
import { directionsSchema } from '@/interface/http/public-schemas';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { parseJson } from '@/interface/http/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/public/directions: a map link for one verified pharmacy, only when the visitor asks. The destination
 * is looked up by ID; a failure is a normal 200 outcome that still shows the pharmacy address. No login, no cookie.
 */
export const POST = handle(async (req, { requestId }) => {
  const c = await getContainer();
  limitPublic(req, c, 'directions');
  const body = await parseJson(req, directionsSchema);
  return jsonResponse(await c.directionsService.directions(body), requestId);
});
