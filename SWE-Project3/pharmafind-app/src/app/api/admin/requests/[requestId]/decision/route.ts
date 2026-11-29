import { getContainer } from '@/composition/container';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { serializeDetails } from '@/interface/http/serialize';
import { parseJson } from '@/interface/http/validate';
import { decisionSchema } from '@/shared/schemas/pharmacy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/admin/requests/{requestId}/decision: approve or reject a pending request (FR-017, FR-018, FR-029). */
export const POST = handle(async (req, { requestId, params }) => {
  const c = await getContainer();
  const admin = await c.guards.requireRole(req, 'admin');
  const input = await parseJson(req, decisionSchema);
  const details = await c.verification.decide(admin.id, params.requestId ?? '', input);
  return jsonResponse(serializeDetails(details), requestId);
});
