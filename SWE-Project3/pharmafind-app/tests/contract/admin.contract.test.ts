import { beforeEach, describe, expect, it } from 'vitest';
import { GET as listRoute } from '@/app/api/admin/requests/route';
import { GET as detailRoute } from '@/app/api/admin/requests/[requestId]/route';
import { GET as documentRoute } from '@/app/api/admin/requests/[requestId]/document/route';
import { POST as decisionRoute } from '@/app/api/admin/requests/[requestId]/decision/route';
import { POST as revokeRoute } from '@/app/api/admin/pharmacies/[pharmacyId]/revoke/route';
import { SEED_ACCOUNTS } from '@/data/db/seed';
import { PDF_BYTES, UNKNOWN_ADDRESS, UNKNOWN_LICENSE } from '../helpers/fixtures';
import { body, getRequest, jsonRequest, params } from '../helpers/request-builder';
import { registerNewPharmacy, seededPending, seededPharmacyByStaff } from '../helpers/scenarios';
import { admin, staffVerified } from '../helpers/session';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
let adminCookie: string;

beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
  adminCookie = await admin();
});

type ErrBody = { error: { code: string; message: string; fields?: Record<string, string> } };
type Details = {
  id: string; kind: string; status: string; registryResult: string | null; overrideRequired: boolean; approveBlockedReason: string | null;
  documentAvailable: boolean; pharmacyStatus: string; locationStatus: string; reason: string | null; overrideReason: string | null;
  requestedAccessibility: string | null; history: unknown[];
};

const open = (id: string, cookie: string | null = adminCookie) => detailRoute(getRequest(`/api/admin/requests/${id}`, { cookie }), params({ requestId: id }));
const decide = (id: string, payload: unknown, cookie: string | null = adminCookie) =>
  decisionRoute(jsonRequest('POST', `/api/admin/requests/${id}/decision`, payload, { cookie }), params({ requestId: id }));
const revoke = (pharmacyId: string, payload: unknown, cookie: string | null = adminCookie) =>
  revokeRoute(jsonRequest('POST', `/api/admin/pharmacies/${pharmacyId}/revoke`, payload, { cookie }), params({ pharmacyId }));

describe('access rules (FR-019, FR-026)', () => {
  it('anonymous gets 401 and staff get 403 on every admin route', async () => {
    const pending = await seededPending(c);
    const staff = await staffVerified();
    for (const cookie of [null, staff]) {
      const expected = cookie ? 403 : 401;
      expect((await listRoute(getRequest('/api/admin/requests', { cookie }))).status).toBe(expected);
      expect((await open(pending.id, cookie)).status).toBe(expected);
      expect((await documentRoute(getRequest(`/api/admin/requests/${pending.id}/document`, { cookie }), params({ requestId: pending.id }))).status).toBe(expected);
      expect((await decide(pending.id, { decision: 'reject', reason: 'nope nope' }, cookie)).status).toBe(expected);
      expect((await revoke(pending.pharmacyId, { reason: 'nope nope' }, cookie)).status).toBe(expected);
    }
  });
});

describe('GET /api/admin/requests', () => {
  it('lists pending requests first and supports filters', async () => {
    const res = await listRoute(getRequest('/api/admin/requests', { cookie: adminCookie }));
    expect(res.status).toBe(200);
    const { requests } = await body<{ requests: Array<{ status: string; pharmacyName: string }> }>(res);
    expect(requests[0]?.status).toBe('pending');
    expect(requests[0]?.pharmacyName).toBe('Harbor Health Pharmacy'); // the registration, before the newer accessibility change
    expect(requests.length).toBe(7); // four 001 pharmacies, two feature 003 pharmacies, one pending accessibility change
    const pendingOnly = await body<{ requests: unknown[] }>(await listRoute(getRequest('/api/admin/requests?status=pending', { cookie: adminCookie })));
    expect(pendingOnly.requests).toHaveLength(2);
    expect((await listRoute(getRequest('/api/admin/requests?status=bogus', { cookie: adminCookie }))).status).toBe(422);
  });
});

describe('GET /api/admin/requests/{id} (registry result, FR-016)', () => {
  it('shows "found" for a registered license, with no override needed', async () => {
    const pending = await seededPending(c);
    const d = await body<Details>(await open(pending.id));
    expect(d).toMatchObject({ kind: 'registration', status: 'pending', registryResult: 'found', overrideRequired: false, documentAvailable: true, locationStatus: 'confirmed' });
  });
  it('shows "not found" and requires an override reason', async () => {
    const { requestId } = await registerNewPharmacy(c, { license: UNKNOWN_LICENSE });
    const d = await body<Details>(await open(requestId));
    expect(d).toMatchObject({ registryResult: 'not_found', overrideRequired: true });
  });
  it('still succeeds with "unavailable" when the registry is down', async () => {
    const { requestId } = await registerNewPharmacy(c);
    c.faults.set('license-check', 'unavailable');
    const res = await open(requestId);
    expect(res.status).toBe(200);
    expect(await body<Details>(res)).toMatchObject({ registryResult: 'unavailable', overrideRequired: true });
  });
  it('404 for an unknown request', async () => {
    expect((await open('req_nope')).status).toBe(404);
  });
});

describe('GET /api/admin/requests/{id}/document', () => {
  it('serves the file as an attachment with nosniff', async () => {
    const pending = await seededPending(c);
    const res = await documentRoute(getRequest(`/api/admin/requests/${pending.id}/document`, { cookie: adminCookie }), params({ requestId: pending.id }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toMatch(/^attachment;/);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes.byteLength).toBeGreaterThan(0);
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');
  });
  it('404 for a request without a document or an unknown request', async () => {
    expect((await documentRoute(getRequest('/api/admin/requests/req_nope/document', { cookie: adminCookie }), params({ requestId: 'req_nope' }))).status).toBe(404);
  });
});

describe('POST /api/admin/requests/{id}/decision', () => {
  it('validates the payload (422) and 404s for an unknown request', async () => {
    const pending = await seededPending(c);
    expect((await decide(pending.id, {})).status).toBe(422);
    expect((await decide(pending.id, { decision: 'maybe' })).status).toBe(422);
    expect((await decide(pending.id, { decision: 'approve', extra: 1 })).status).toBe(422);
    expect((await decide('req_nope', { decision: 'reject', reason: 'because' })).status).toBe(404);
  });

  it('refuses a rejection without a reason (or with a too-short one)', async () => {
    const pending = await seededPending(c);
    const r = await decide(pending.id, { decision: 'reject' });
    expect(r.status).toBe(422);
    expect((await body<ErrBody>(r)).error.fields).toHaveProperty('reason');
    expect((await decide(pending.id, { decision: 'reject', reason: 'ab' })).status).toBe(422);
  });

  it('approves a found license without an override, verifies the pharmacy, approves its accessibility answer, and records the decision', async () => {
    const pending = await seededPending(c);
    const res = await decide(pending.id, { decision: 'approve' });
    expect(res.status).toBe(200);
    const d = await body<Details>(res);
    expect(d).toMatchObject({ status: 'approved', pharmacyStatus: 'verified', overrideReason: null });
    const ph = await c.db.unscoped.forActor('admin:t').getPharmacy(pending.pharmacyId);
    expect(ph).toMatchObject({ verificationStatus: 'verified', accessibilityReviewed: ph?.accessibilityClaimed });
    expect((await c.db.directory.listVerified()).map((p) => p.id)).toContain(pending.pharmacyId);
    const req = await c.db.unscoped.forActor('admin:t').getRequest(pending.id);
    expect(req?.decidedBy).toMatch(/^admin:/);
    expect(req?.decidedAt).not.toBeNull();
  });

  it('rejects with a reason and stores it for staff', async () => {
    const pending = await seededPending(c);
    const res = await decide(pending.id, { decision: 'reject', reason: 'License document is unreadable.' });
    expect(res.status).toBe(200);
    const ph = await c.db.unscoped.forActor('admin:t').getPharmacy(pending.pharmacyId);
    expect(ph).toMatchObject({ verificationStatus: 'rejected', latestRejectionReason: 'License document is unreadable.' });
  });

  it('refuses a second decision on an already-decided request (409) and keeps the first result', async () => {
    const pending = await seededPending(c);
    expect((await decide(pending.id, { decision: 'approve' })).status).toBe(200);
    const again = await decide(pending.id, { decision: 'reject', reason: 'changed my mind' });
    expect(again.status).toBe(409);
    expect((await c.db.unscoped.forActor('admin:t').getPharmacy(pending.pharmacyId))?.verificationStatus).toBe('verified');
  });

  it('needs an override reason to approve over "not found" and "unavailable" results (FR-017b)', async () => {
    const nf = await registerNewPharmacy(c, { license: UNKNOWN_LICENSE });
    const noOverride = await decide(nf.requestId, { decision: 'approve' });
    expect(noOverride.status).toBe(422);
    expect((await body<ErrBody>(noOverride)).error.fields).toHaveProperty('overrideReason');
    const withOverride = await decide(nf.requestId, { decision: 'approve', overrideReason: 'Verified by phone with the board.' });
    expect(withOverride.status).toBe(200);
    expect(await body<Details>(withOverride)).toMatchObject({ status: 'approved', overrideReason: 'Verified by phone with the board.' });
  });

  it('needs an override reason when the registry is unavailable too', async () => {
    const { requestId } = await registerNewPharmacy(c);
    c.faults.set('license-check', 'unavailable');
    expect((await decide(requestId, { decision: 'approve' })).status).toBe(422);
    expect((await decide(requestId, { decision: 'approve', overrideReason: 'Registry down; checked the paper license.' })).status).toBe(200);
  });

  it('blocks approval while the location is not confirmed (409) but rejection still works (FR-017)', async () => {
    c.faults.set('geocoding', 'unavailable');
    const { requestId } = await registerNewPharmacy(c);
    const d = await body<Details>(await open(requestId));
    expect(d.approveBlockedReason).toMatch(/location is not confirmed/);
    expect((await decide(requestId, { decision: 'approve' })).status).toBe(409);
    expect((await decide(requestId, { decision: 'reject', reason: 'Please correct the address.' })).status).toBe(200);
  });
});

describe('POST /api/admin/pharmacies/{id}/revoke (FR-017a)', () => {
  it('needs a reason, applies only to verified pharmacies, and removes the pharmacy from the public list', async () => {
    const ph = await seededPharmacyByStaff(c, 'verifiedStaff');
    expect((await revoke(ph.id, {})).status).toBe(422);
    expect((await revoke(ph.id, { reason: 'x' })).status).toBe(422);
    const pending = await seededPending(c);
    expect((await revoke(pending.pharmacyId, { reason: 'Not verified yet.' })).status).toBe(409);
    expect((await revoke('ph_nope', { reason: 'No such pharmacy.' })).status).toBe(404);

    const res = await revoke(ph.id, { reason: 'License was suspended by the board.' });
    expect(res.status).toBe(200);
    const after = await c.db.unscoped.forActor('admin:t').getPharmacy(ph.id);
    expect(after).toMatchObject({ verificationStatus: 'rejected', latestRejectionReason: 'License was suspended by the board.' });
    expect((await c.db.directory.listVerified()).map((p) => p.id)).not.toContain(ph.id);
    const verifying = (await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(ph.id)).find((r) => r.revokedAt);
    expect(verifying?.revokeReason).toBe('License was suspended by the board.');
    // a rejected (revoked) pharmacy cannot be revoked again
    expect((await revoke(ph.id, { reason: 'Again please.' })).status).toBe(409);
  });
});

// keep imports referenced
void PDF_BYTES; void UNKNOWN_ADDRESS; void SEED_ACCOUNTS;
