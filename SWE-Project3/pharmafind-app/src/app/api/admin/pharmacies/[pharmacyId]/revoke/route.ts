import { getContainer } from '@/composition/container';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { parseJson } from '@/interface/http/validate';
import { revokeSchema } from '@/shared/schemas/pharmacy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/admin/pharmacies/{pharmacyId}/revoke: revoke a verified pharmacy with a reason (FR-017a). */
export const POST = handle(async (req, { requestId, params }) => {
  const c = await getContainer();
  const admin = await c.guards.requireRole(req, 'admin');
  const { reason } = await parseJson(req, revokeSchema);
  const r = await c.verification.revoke(admin.id, params.pharmacyId ?? '', reason);
  return jsonResponse({ ...r, submittedAt: r.submittedAt.toISOString() }, requestId);
});
