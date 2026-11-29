import { z } from 'zod';
import { getContainer } from '@/composition/container';
import { assertDemoMode } from '@/interface/http/demo-guard';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { parseJson } from '@/interface/http/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({ advanceMinutes: z.number().int().min(1).max(10080) }).strict();

/** POST /api/demo/clock: advance the demo clock (DEMO_MODE only). GET returns the current demo time. */
export const POST = handle(async (req, { requestId }) => {
  const c = await getContainer();
  assertDemoMode(c.config);
  const { advanceMinutes } = await parseJson(req, schema);
  c.clock.advanceMinutes(advanceMinutes);
  return jsonResponse({ now: c.clock.now().toISOString() }, requestId);
});

export const GET = handle(async (_req, { requestId }) => {
  const c = await getContainer();
  assertDemoMode(c.config);
  return jsonResponse({ now: c.clock.now().toISOString() }, requestId);
});
