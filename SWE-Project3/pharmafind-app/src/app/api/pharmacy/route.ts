import { getContainer } from '@/composition/container';
import { handle } from '@/interface/http/route';
import { parseRegistrationForm } from '@/interface/http/pharmacy-form';
import { jsonResponse } from '@/interface/http/responses';
import { parseJson } from '@/interface/http/validate';
import { notFound } from '@/shared/errors';
import { profileEditSchema } from '@/shared/schemas/pharmacy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/pharmacy: the caller's own pharmacy and status, or null (FR-014, FR-020). Staff only. */
export const GET = handle(async (req, { requestId }) => {
  const c = await getContainer();
  const { scope } = await c.guards.requireStaff(req);
  if (!scope) return jsonResponse({ pharmacy: null }, requestId);
  return jsonResponse({ pharmacy: await c.ownPharmacy.getOwnView(scope) }, requestId);
});

/** POST /api/pharmacy: register the caller's pharmacy with a license document (FR-010 to FR-013). Staff only. */
export const POST = handle(
  async (req, { requestId }) => {
    const c = await getContainer();
    const { account } = await c.guards.requireStaff(req);
    const { fields, file } = await parseRegistrationForm(req);
    const document = await c.documents.prepare(file);
    const { pharmacy, request } = await c.registration.register(account, fields, document);
    return jsonResponse(c.ownPharmacy.viewOf(pharmacy, [request]), requestId, { status: 201 });
  },
  { body: ['multipart'] },
);

/**
 * PATCH /api/pharmacy: edit a verified pharmacy's contact details and/or accessibility, or correct the
 * address of a pending pharmacy whose location is unconfirmed (FR-011b, FR-021a, FR-021b).
 */
export const PATCH = handle(async (req, { requestId }) => {
  const c = await getContainer();
  const { scope } = await c.guards.requireStaff(req);
  if (!scope) throw notFound();
  const input = await parseJson(req, profileEditSchema);
  return jsonResponse(await c.profile.editProfile(scope, input), requestId);
});
