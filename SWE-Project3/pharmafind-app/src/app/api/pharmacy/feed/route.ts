import { z } from 'zod';
import { getContainer } from '@/composition/container';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { parseJson } from '@/interface/http/validate';
import { noPharmacy } from '@/shared/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Request shape only; address and interval rules are checked in L3. The access key is never returned. */
const putSchema = z
  .object({
    address: z.string({ error: 'Enter the feed address.' }).max(4096, 'The feed address is too long.'),
    intervalMinutes: z.number({ error: 'The pull interval must be a whole number of minutes.' }),
    credential: z.string({ error: 'The access key must be text.' }).nullable().optional(),
  })
  .strict();

/** GET /api/pharmacy/feed: feed settings and latest results (staff only; the key is never returned). */
export const GET = handle(async (req, { requestId }) => {
  const c = await getContainer();
  const { scope } = await c.guards.requireStaff(req);
  if (!scope) throw noPharmacy();
  return jsonResponse(await c.feedSettings.get(scope), requestId);
});

/**
 * PUT /api/pharmacy/feed: connect or change the feed. The connection is tested first and the feed is enabled
 * only if the test passes (200); otherwise 422 with the state and `testOutcome`.
 */
export const PUT = handle(async (req, { requestId }) => {
  const c = await getContainer();
  const { scope } = await c.guards.requireStaff(req);
  if (!scope) throw noPharmacy();
  const body = await parseJson(req, putSchema);
  const r = await c.feedSettings.connect(scope, body);
  return jsonResponse(r.state, requestId, { status: r.enabled ? 200 : 422 });
});

/** DELETE /api/pharmacy/feed: disable the feed (settings are kept; pulls stop). */
export const DELETE = handle(
  async (req, { requestId }) => {
    const c = await getContainer();
    const { scope } = await c.guards.requireStaff(req);
    if (!scope) throw noPharmacy();
    return jsonResponse(await c.feedSettings.disable(scope), requestId);
  },
  { body: ['none', 'json'] },
);
