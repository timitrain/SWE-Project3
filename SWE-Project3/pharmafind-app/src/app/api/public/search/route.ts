import { getContainer } from '@/composition/container';
import { limitPublic } from '@/interface/http/public-limits';
import { searchSchema } from '@/interface/http/public-schemas';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { parseJson } from '@/interface/http/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/public/search: find a medicine near an origin. No login and no cookie. A POST body so the visitor's
 * location and search words are never in a URL or a log (FR-010); every response is `no-store`; the server
 * remembers nothing between requests.
 */
export const POST = handle(async (req, { requestId }) => {
  const c = await getContainer();
  limitPublic(req, c, 'search');
  const body = await parseJson(req, searchSchema);
  return jsonResponse(await c.search.search(body), requestId);
});
