import { z } from 'zod';
import { getContainer } from '@/composition/container';
import { assertDemoMode } from '@/interface/http/demo-guard';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { parseJson } from '@/interface/http/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z
  .object({ adapter: z.enum(['email', 'license-check', 'geocoding', 'drug-reference', 'pos-feed', 'directions']), mode: z.enum(['none', 'unavailable', 'slow']) })
  .strict();

/** POST /api/demo/faults: set a mock adapter's fault mode (DEMO_MODE only). GET lists current modes. */
export const POST = handle(async (req, { requestId }) => {
  const c = await getContainer();
  assertDemoMode(c.config);
  const { adapter, mode } = await parseJson(req, schema);
  c.faults.set(adapter, mode);
  return jsonResponse({ faults: c.faults.all() }, requestId);
});

export const GET = handle(async (_req, { requestId }) => {
  const c = await getContainer();
  assertDemoMode(c.config);
  return jsonResponse({ faults: c.faults.all() }, requestId);
});
