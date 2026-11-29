import { getContainer } from '@/composition/container';
import { assertDemoMode } from '@/interface/http/demo-guard';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/demo/jobs/run: run all scheduled jobs now (DEMO_MODE only). */
export const POST = handle(
  async (_req, { requestId }) => {
    const c = await getContainer();
    assertDemoMode(c.config);
    return jsonResponse({ results: await c.scheduler.runAll() }, requestId);
  },
  { body: ['none', 'json'] },
);
