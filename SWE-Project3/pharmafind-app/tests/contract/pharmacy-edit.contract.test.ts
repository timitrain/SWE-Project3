import { beforeEach, describe, expect, it } from 'vitest';
import { PATCH, GET } from '@/app/api/pharmacy/route';
import { POST as resubmit } from '@/app/api/pharmacy/resubmit/route';
import { EXE_BYTES, KNOWN_ADDRESS, registrationForm, UNKNOWN_ADDRESS } from '../helpers/fixtures';
import { body, formRequest, getRequest, jsonRequest } from '../helpers/request-builder';
import { registerNewPharmacy, seededPharmacyByStaff } from '../helpers/scenarios';
import { admin, staffNew, staffPending, staffRejected, staffVerified } from '../helpers/session';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

type View = {
  id: string; verificationStatus: string; liveToConsumers: boolean; accessibilityReviewed: string | null; accessibilityClaimed: string;
  accessibilityChangeUnderReview: boolean; locationStatus: string; phone: string; address: { line1: string }; latestRejectionReason: string | null;
};
type Err = { error: { code: string; message: string; fields?: Record<string, string> } };

const patch = (cookie: string | null, payload: unknown) => PATCH(jsonRequest('PATCH', '/api/pharmacy', payload, { cookie }));
const own = async (cookie: string) => (await body<{ pharmacy: View }>(await GET(getRequest('/api/pharmacy', { cookie })))).pharmacy;
const publicNames = async () => (await c.db.directory.listVerified()).map((p) => p.name);

describe('access rules', () => {
  it('anonymous 401, administrator 403, staff without a pharmacy 404', async () => {
    expect((await patch(null, { accessibility: 'no' })).status).toBe(401);
    expect((await resubmit(formRequest('POST', '/api/pharmacy/resubmit', registrationForm(), { cookie: null }))).status).toBe(401);
    const adminCookie = await admin();
    expect((await patch(adminCookie, { accessibility: 'no' })).status).toBe(403);
    expect((await resubmit(formRequest('POST', '/api/pharmacy/resubmit', registrationForm(), { cookie: adminCookie }))).status).toBe(403);
    const none = await staffNew();
    expect((await patch(none, { accessibility: 'no' })).status).toBe(404);
    expect((await resubmit(formRequest('POST', '/api/pharmacy/resubmit', registrationForm(), { cookie: none }))).status).toBe(404);
  });
  it('rejects non-JSON bodies on PATCH (415)', async () => {
    const cookie = await staffVerified();
    expect((await PATCH(formRequest('PATCH', '/api/pharmacy', new FormData(), { cookie }))).status).toBe(415);
  });
});

describe('PATCH /api/pharmacy on a verified pharmacy', () => {
  it('validates input: empty, unknown fields, name and license changes, bad values (422)', async () => {
    const cookie = await staffVerified();
    for (const bad of [{}, { name: 'New Name' }, { licenseNumber: 'PH-TX-100999' }, { phone: 'abc' }, { accessibility: 'maybe' }, { confirmWillHide: true }]) {
      expect((await patch(cookie, bad)).status, JSON.stringify(bad)).toBe(422);
    }
    expect((await own(cookie)).verificationStatus).toBe('verified');
  });

  it('refuses an address change (422)', async () => {
    const cookie = await staffVerified();
    const res = await patch(cookie, { address: KNOWN_ADDRESS });
    expect(res.status).toBe(422);
    expect((await body<Err>(res)).error.fields).toHaveProperty('address');
  });

  it('a contact change without confirmation is refused (409) and nothing changes', async () => {
    const cookie = await staffVerified();
    const res = await patch(cookie, { phone: '(214) 555-0777' });
    expect(res.status).toBe(409);
    expect((await body<Err>(res)).error.fields).toHaveProperty('confirmWillHide');
    expect(await own(cookie)).toMatchObject({ verificationStatus: 'verified', phone: '(214) 555-0101' });
  });

  it('a confirmed contact change returns the pharmacy to pending, hides it, and creates a request for administrators', async () => {
    const cookie = await staffVerified();
    const res = await patch(cookie, { phone: '(214) 555-0777', confirmWillHide: true });
    expect(res.status).toBe(200);
    expect(await body<View>(res)).toMatchObject({ verificationStatus: 'pending', liveToConsumers: false, phone: '(214) 555-0777' });
    expect(await publicNames()).not.toContain('Main Street Pharmacy');
    const ph = await seededPharmacyByStaff(c, 'verifiedStaff');
    const reqs = await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(ph.id);
    expect(reqs.filter((r) => r.kind === 'profile_change' && r.status === 'pending')).toHaveLength(1);
  });

  it('an accessibility-only change keeps the pharmacy verified and visible with the last reviewed value', async () => {
    const cookie = await staffVerified();
    const res = await patch(cookie, { accessibility: 'no' });
    expect(res.status).toBe(200);
    expect(await body<View>(res)).toMatchObject({ verificationStatus: 'verified', liveToConsumers: true, accessibilityClaimed: 'no', accessibilityReviewed: 'yes', accessibilityChangeUnderReview: true });
    const pub = (await c.db.directory.listVerified()).find((p) => p.name === 'Main Street Pharmacy');
    expect(pub?.accessibility).toBe('yes');
  });

  it('an accessibility answer equal to the reviewed value changes nothing', async () => {
    const cookie = await staffVerified();
    const before = (await c.db.unscoped.forActor('admin:t').listRequests()).length;
    const res = await patch(cookie, { accessibility: 'yes' });
    expect(res.status).toBe(200);
    expect((await body<View>(res)).accessibilityChangeUnderReview).toBe(false);
    expect((await c.db.unscoped.forActor('admin:t').listRequests()).length).toBe(before);
  });
});

describe('PATCH /api/pharmacy on other states', () => {
  it('a pending pharmacy with a confirmed location cannot be edited (409)', async () => {
    expect((await patch(await staffPending(), { phone: '(214) 555-0888' })).status).toBe(409);
  });
  it('a rejected pharmacy must resubmit instead (409)', async () => {
    expect((await patch(await staffRejected(), { phone: '(214) 555-0888' })).status).toBe(409);
  });
});

describe('address correction on a pending pharmacy with an unconfirmed location (FR-011b)', () => {
  async function pendingUnconfirmed() {
    c.faults.set('geocoding', 'unavailable');
    const r = await registerNewPharmacy(c, { address: UNKNOWN_ADDRESS });
    c.faults.set('geocoding', 'none');
    return r;
  }

  it('accepts an address-only change, locates it, and updates the open request without creating a new one', async () => {
    const { pharmacyId } = await pendingUnconfirmed();
    const cookie = await staffNew();
    const before = await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(pharmacyId);
    const res = await patch(cookie, { address: KNOWN_ADDRESS });
    expect(res.status).toBe(200);
    expect(await body<View>(res)).toMatchObject({ locationStatus: 'confirmed', verificationStatus: 'pending', address: { line1: '320 Maple Dr' } });
    const after = await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(pharmacyId);
    expect(after).toHaveLength(before.length);
    expect(after[0]?.submission.address.line1).toBe('320 Maple Dr');
  });

  it('refuses an address that still cannot be found (422) and changes nothing', async () => {
    const { pharmacyId } = await pendingUnconfirmed();
    const res = await patch(await staffNew(), { address: { ...UNKNOWN_ADDRESS, line1: '2 Nowhere Pl' } });
    expect(res.status).toBe(422);
    expect((await body<Err>(res)).error.fields).toHaveProperty('address');
    expect((await c.db.unscoped.forActor('admin:t').getPharmacy(pharmacyId))?.address.line1).toBe(UNKNOWN_ADDRESS.line1);
  });

  it('allows only the address in this state (other fields 422)', async () => {
    await pendingUnconfirmed();
    expect((await patch(await staffNew(), { phone: '(214) 555-0999' })).status).toBe(422);
    expect((await patch(await staffNew(), { address: KNOWN_ADDRESS, phone: '(214) 555-0999' })).status).toBe(422);
  });

  it('saves as "not yet confirmed" and keeps retrying when the address service is down', async () => {
    const { pharmacyId } = await pendingUnconfirmed();
    c.faults.set('geocoding', 'unavailable');
    const res = await patch(await staffNew(), { address: KNOWN_ADDRESS });
    expect(res.status).toBe(200);
    expect(await body<View>(res)).toMatchObject({ locationStatus: 'not_yet_confirmed' });
    expect((await c.db.unscoped.forActor('admin:t').getPharmacy(pharmacyId))?.locationRetryAt).not.toBeNull();
  });
});

describe('POST /api/pharmacy/resubmit (FR-021)', () => {
  it('resubmits a rejected pharmacy: back to pending with a new request and the reason cleared', async () => {
    const cookie = await staffRejected();
    const res = await resubmit(formRequest('POST', '/api/pharmacy/resubmit', registrationForm({ name: 'River Road Rx', licenseNumber: 'PH-TX-100238', address: { line1: '15 River Rd', city: 'Lakeside', state: 'TX', postalCode: '75003' } }), { cookie }));
    expect(res.status).toBe(200);
    expect(await body<View>(res)).toMatchObject({ verificationStatus: 'pending', liveToConsumers: false, latestRejectionReason: null });
    const ph = await seededPharmacyByStaff(c, 'rejectedStaff');
    const reqs = await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(ph.id);
    expect(reqs).toHaveLength(2);
    expect(reqs.find((r) => r.kind === 'resubmission')?.status).toBe('pending');
    expect(ph.licenseNumber).toBe('PH-TX-100238');
  });

  it('validates like registration: missing fields, bad address, bad document (422)', async () => {
    const cookie = await staffRejected();
    expect((await resubmit(formRequest('POST', '/api/pharmacy/resubmit', new FormData(), { cookie }))).status).toBe(422);
    expect((await resubmit(formRequest('POST', '/api/pharmacy/resubmit', registrationForm({ address: UNKNOWN_ADDRESS }), { cookie }))).status).toBe(422);
    expect((await resubmit(formRequest('POST', '/api/pharmacy/resubmit', registrationForm({ file: { bytes: EXE_BYTES, name: 'a.pdf', type: 'application/pdf' } }), { cookie }))).status).toBe(422);
    expect((await own(cookie)).verificationStatus).toBe('rejected');
  });

  it('is refused (409) for pending and verified pharmacies', async () => {
    for (const cookie of [await staffPending(), await staffVerified()]) {
      expect((await resubmit(formRequest('POST', '/api/pharmacy/resubmit', registrationForm(), { cookie }))).status).toBe(409);
    }
  });
});
