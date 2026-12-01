import { z } from 'zod';
import { getContainer } from '@/composition/container';
import { assertDemoMode } from '@/interface/http/demo-guard';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { parseJson } from '@/interface/http/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({ version: z.union([z.literal(1), z.literal(2), z.literal(3)]) }).strict();

/** POST /api/demo/reference: switch the mock drug reference version (DEMO_MODE only). GET returns it. */
export const POST = handle(async (req, { requestId }) => {
  const c = await getContainer();
  assertDemoMode(c.config);
  const { version } = await parseJson(req, schema);
  c.drugReference.setVersion(version);
  return jsonResponse({ version: c.drugReference.getVersion() }, requestId);
});

export const GET = handle(async (_req, { requestId }) => {
  const c = await getContainer();
  assertDemoMode(c.config);
  return jsonResponse({ version: c.drugReference.getVersion() }, requestId);
});
