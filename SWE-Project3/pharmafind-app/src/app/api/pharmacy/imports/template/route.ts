import { getContainer } from '@/composition/container';
import { handle } from '@/interface/http/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/pharmacy/imports/template: the CSV header row only (staff only). */
export const GET = handle(async (req, { requestId }) => {
  const c = await getContainer();
  await c.guards.requireStaff(req);
  return new Response('catalog_id,stock,price,pharmacy_id\n', {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="pharmafind-stock-template.csv"',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      'X-Request-Id': requestId,
    },
  });
});
