import { getContainer } from '@/composition/container';
import { handle } from '@/interface/http/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/admin/requests/{requestId}/document: the license document as an attachment (FR-027). Admin only. */
export const GET = handle(async (req, { requestId, params }) => {
  const c = await getContainer();
  const admin = await c.guards.requireRole(req, 'admin');
  const { meta, bytes } = await c.verification.getDocument(admin.id, params.requestId ?? '');
  return new Response(bytes as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': meta.mimeType,
      'Content-Disposition': `attachment; filename="${meta.fileName.replace(/"/g, '')}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      'X-Request-Id': requestId,
    },
  });
});
