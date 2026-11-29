import { getContainer } from '@/composition/container';
import { handle } from '@/interface/http/route';
import { notFound } from '@/shared/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/pharmacy/documents/{documentId}: the caller's own license document as an attachment (FR-027).
 * The document ID is checked against the caller's scope; anyone else's document is a plain 404.
 */
export const GET = handle(async (req, { requestId, params }) => {
  const c = await getContainer();
  const { scope } = await c.guards.requireStaff(req);
  if (!scope) throw notFound();
  const { meta, bytes } = await c.ownPharmacy.getOwnDocument(scope, params.documentId ?? '');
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
