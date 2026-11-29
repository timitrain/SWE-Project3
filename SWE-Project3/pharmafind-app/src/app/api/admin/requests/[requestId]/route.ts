import { getContainer } from '@/composition/container';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { serializeDetails } from '@/interface/http/serialize';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/requests/{requestId}: details, registry result and document availability (FR-015,
 * FR-016). Opening a pending request runs the license check; an unavailable registry still succeeds.
 */
export const GET = handle(async (req, { requestId, params }) => {
  const c = await getContainer();
  const admin = await c.guards.requireRole(req, 'admin');
  const details = await c.verification.open(admin.id, params.requestId ?? '');
  return jsonResponse(serializeDetails(details), requestId);
});
