import { z } from 'zod';
import { getContainer } from '@/composition/container';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { parseWith } from '@/interface/http/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const query = z
  .object({
    status: z.enum(['pending', 'approved', 'rejected']).optional(),
    kind: z.enum(['registration', 'resubmission', 'profile_change', 'accessibility_change']).optional(),
  })
  .strict();

/** GET /api/admin/requests: verification requests, pending first (FR-015). Administrator only. */
export const GET = handle(async (req, { requestId }) => {
  const c = await getContainer();
  const admin = await c.guards.requireRole(req, 'admin');
  const url = new URL(req.url);
  const filter = parseWith(query, {
    status: url.searchParams.get('status') ?? undefined,
    kind: url.searchParams.get('kind') ?? undefined,
  });
  const requests = await c.verification.list(admin.id, filter);
  return jsonResponse({ requests: requests.map((r) => ({ ...r, submittedAt: r.submittedAt.toISOString() })) }, requestId);
});
