import { getContainer } from '@/composition/container';
import { assertDemoMode } from '@/interface/http/demo-guard';
import { emptyResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/demo/reset: reset the mock data to the seed (DEMO_MODE only). */
export const POST = handle(
  async (_req, { requestId }) => {
    const c = await getContainer();
    assertDemoMode(c.config);
    await c.reset();
    return emptyResponse(requestId, 204);
  },
  { body: ['none', 'json'] },
);
