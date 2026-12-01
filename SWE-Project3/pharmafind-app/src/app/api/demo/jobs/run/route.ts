import { getContainer } from '@/composition/container';
import { assertDemoMode } from '@/interface/http/demo-guard';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { parseJson } from '@/interface/http/validate';
import { z } from 'zod';
import { notFound } from '@/shared/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({ job: z.string().min(1).max(60).optional() }).strict();

/** POST /api/demo/jobs/run: run all scheduled jobs now, or one job by name (DEMO_MODE only). */
export const POST = handle(
  async (req, { requestId }) => {
    const c = await getContainer();
    assertDemoMode(c.config);
    const { job } = await parseJson(req, schema);
    if (job) {
      if (!c.scheduler.has(job)) throw notFound('Unknown job.');
      return jsonResponse({ results: [await c.scheduler.runJob(job)] }, requestId);
    }
    return jsonResponse({ results: await c.scheduler.runAll() }, requestId);
  },
  { body: ['none', 'json'] },
);
