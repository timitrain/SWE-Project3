import { getContainer } from '@/composition/container';
import { assertCronSecret } from '@/interface/http/demo-guard';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { notFound } from '@/shared/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/cron/{job}: run one scheduled job (Vercel Cron sends GET with the bearer secret). */
export const GET = handle(async (req, { requestId, params }) => {
  const c = await getContainer();
  assertCronSecret(req, c.config);
  const name = params.job ?? '';
  if (!c.scheduler.has(name)) throw notFound('Unknown job.');
  const result = await c.scheduler.runJob(name);
  return jsonResponse(result, requestId);
});
