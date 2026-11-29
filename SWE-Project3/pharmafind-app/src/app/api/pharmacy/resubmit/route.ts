import { getContainer } from '@/composition/container';
import { parseRegistrationForm } from '@/interface/http/pharmacy-form';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { notFound } from '@/shared/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/pharmacy/resubmit: correct details and upload a new license document for a rejected pharmacy (FR-021). */
export const POST = handle(
  async (req, { requestId }) => {
    const c = await getContainer();
    const { scope } = await c.guards.requireStaff(req);
    if (!scope) throw notFound();
    const { fields, file } = await parseRegistrationForm(req);
    const document = await c.documents.prepare(file);
    const view = await c.profile.resubmit(scope, fields, document);
    return jsonResponse(view, requestId);
  },
  { body: ['multipart'] },
);
