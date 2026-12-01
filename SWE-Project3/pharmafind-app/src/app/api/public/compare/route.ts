import { getContainer } from '@/composition/container';
import { limitPublic } from '@/interface/http/public-limits';
import { compareSchema } from '@/interface/http/public-schemas';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { parseJson } from '@/interface/http/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/public/compare: check a selection (purpose `select`) or return the side-by-side comparison (purpose
 * `view`). The rules (two to four, same medicine, still available) are enforced by L3. No login, no cookie, no
 * stored selection; every response is `no-store`.
 */
export const POST = handle(async (req, { requestId }) => {
  const c = await getContainer();
  limitPublic(req, c, 'other');
  const body = await parseJson(req, compareSchema);
  return jsonResponse(await c.compare.compare(body), requestId);
});
