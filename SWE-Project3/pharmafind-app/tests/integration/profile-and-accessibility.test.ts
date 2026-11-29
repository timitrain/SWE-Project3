import { beforeEach, describe, expect, it } from 'vitest';
import { SEED_ACCOUNTS } from '@/data/db/seed';
import { createPharmacyScope } from '@/data/db/ports';
import { retryGeocoding } from '@/logic/scheduler/jobs/retry-geocoding';
import { KNOWN_ADDRESS, PDF_BYTES, UNKNOWN_ADDRESS } from '../helpers/fixtures';
import { registerNewPharmacy, seededPharmacyByStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

const admin = () => c.db.unscoped.forActor('admin:t');
async function mainStreet() {
  const p = await seededPharmacyByStaff(c, 'verifiedStaff');
  return { p, scope: createPharmacyScope(p.ownerAccountId, p.id) };
}
const pubAccessibility = async (name: string) => (await c.db.directory.listVerified()).find((x) => x.name === name)?.accessibility;
const file = () => new File([PDF_BYTES as BlobPart], 'license.pdf', { type: 'application/pdf' });
const mailTo = (email: string) => c.email.mailbox().filter((m) => m.to === email);

describe('contact change on a verified pharmacy', () => {
  it('moves it to pending with a profile_change request; approving verifies it again and approves the accessibility answer', async () => {
    const { p, scope } = await mainStreet();
    await c.profile.editProfile(scope, { phone: '(214) 555-0777', accessibility: 'no', confirmWillHide: true });
    const after = await admin().getPharmacy(p.id);
    expect(after).toMatchObject({ verificationStatus: 'pending', phone: '(214) 555-0777', accessibilityClaimed: 'no', accessibilityReviewed: 'yes' });
    expect((await c.visibility.listVerified()).map((x) => x.name)).not.toContain('Main Street Pharmacy');
    const req = (await admin().listRequestsForPharmacy(p.id)).find((r) => r.kind === 'profile_change')!;
    await c.verification.decide('adm_1', req.id, { decision: 'approve', overrideReason: undefined });
    const approved = await admin().getPharmacy(p.id);
    expect(approved).toMatchObject({ verificationStatus: 'verified', accessibilityReviewed: 'no' });
    expect(await pubAccessibility('Main Street Pharmacy')).toBe('no');
  });

  it('a pending accessibility request is replaced when contact details are changed too', async () => {
    const { p, scope } = await mainStreet();
    await c.profile.editProfile(scope, { accessibility: 'no' });
    await c.profile.editProfile(scope, { phone: '(214) 555-0666', confirmWillHide: true });
    const reqs = await admin().listRequestsForPharmacy(p.id);
    const acc = reqs.find((r) => r.kind === 'accessibility_change')!;
    expect(acc).toMatchObject({ status: 'rejected', reason: 'Replaced by a newer request.' });
    expect(reqs.filter((r) => r.status === 'pending')).toHaveLength(1);
  });

  it('refuses name, license and address changes while verified', async () => {
    const { scope } = await mainStreet();
    await expect(c.profile.editProfile(scope, { address: KNOWN_ADDRESS })).rejects.toMatchObject({ code: 'validation' });
  });
});

describe('accessibility-only change (FR-021b, constitution Principle VII)', () => {
  it('stays verified and visible; consumers keep the last reviewed value until an administrator approves', async () => {
    const { p, scope } = await mainStreet();
    await c.profile.editProfile(scope, { accessibility: 'no' });
    const mid = await admin().getPharmacy(p.id);
    expect(mid).toMatchObject({ verificationStatus: 'verified', accessibilityClaimed: 'no', accessibilityPendingReview: 'no', accessibilityReviewed: 'yes' });
    expect(await pubAccessibility('Main Street Pharmacy')).toBe('yes');
    const req = (await admin().listRequestsForPharmacy(p.id)).find((r) => r.kind === 'accessibility_change')!;
    expect(req).toMatchObject({ status: 'pending', currentReviewedAccessibility: 'yes', requestedAccessibility: 'no' });
    const details = await c.verification.open('adm_1', req.id);
    expect(details).toMatchObject({ currentReviewedAccessibility: 'yes', requestedAccessibility: 'no', registryResult: null });

    await c.verification.decide('adm_1', req.id, { decision: 'approve' });
    expect(await pubAccessibility('Main Street Pharmacy')).toBe('no');
    expect(await admin().getPharmacy(p.id)).toMatchObject({ accessibilityReviewed: 'no', accessibilityPendingReview: null, verificationStatus: 'verified' });
  });

  it('rejecting keeps the old value, reverts the claim, and emails the reason', async () => {
    const { p, scope } = await mainStreet();
    await c.profile.editProfile(scope, { accessibility: 'no' });
    const req = (await admin().listRequestsForPharmacy(p.id)).find((r) => r.kind === 'accessibility_change')!;
    await expect(c.verification.decide('adm_1', req.id, { decision: 'reject' })).rejects.toMatchObject({ code: 'validation' });
    await c.verification.decide('adm_1', req.id, { decision: 'reject', reason: 'Photos show a step at the entrance.' });
    expect(await admin().getPharmacy(p.id)).toMatchObject({ verificationStatus: 'verified', accessibilityReviewed: 'yes', accessibilityClaimed: 'yes', accessibilityPendingReview: null, latestRejectionReason: null });
    expect(await pubAccessibility('Main Street Pharmacy')).toBe('yes');
    const mail = mailTo(SEED_ACCOUNTS.verifiedStaff);
    expect(mail).toHaveLength(1);
    expect(mail[0]?.kind).toBe('accessibility_rejection');
    expect(mail[0]?.body).toContain('Photos show a step at the entrance.');
  });

  it('a newer answer replaces a still-pending one: one pending request, latest value', async () => {
    const { p, scope } = await mainStreet();
    await c.profile.editProfile(scope, { accessibility: 'no' });
    await c.profile.editProfile(scope, { accessibility: 'unknown' });
    const pending = (await admin().listRequestsForPharmacy(p.id)).filter((r) => r.kind === 'accessibility_change' && r.status === 'pending');
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ requestedAccessibility: 'unknown' });
    expect(await admin().getPharmacy(p.id)).toMatchObject({ accessibilityPendingReview: 'unknown', accessibilityReviewed: 'yes' });
  });

  it('going back to the reviewed value withdraws the pending change', async () => {
    const { p, scope } = await mainStreet();
    await c.profile.editProfile(scope, { accessibility: 'no' });
    await c.profile.editProfile(scope, { accessibility: 'yes' });
    expect(await admin().getPharmacy(p.id)).toMatchObject({ accessibilityPendingReview: null, accessibilityClaimed: 'yes' });
    const reqs = (await admin().listRequestsForPharmacy(p.id)).filter((r) => r.kind === 'accessibility_change');
    expect(reqs).toHaveLength(1);
    expect(reqs[0]?.status).toBe('rejected');
  });

  it('the public view never shows an accessibility value that has not been reviewed', async () => {
    const { scope } = await mainStreet();
    await c.profile.editProfile(scope, { accessibility: 'unknown' });
    expect(await pubAccessibility('Main Street Pharmacy')).toBe('yes');
  });
});

describe('address correction while pending (FR-011b)', () => {
  it('resets the status, updates the open request, and the retry job confirms it once the service is back', async () => {
    c.faults.set('geocoding', 'unavailable');
    const { account, pharmacyId } = await registerNewPharmacy(c, { address: UNKNOWN_ADDRESS });
    const scope = createPharmacyScope(account.id, pharmacyId);
    const countBefore = (await admin().listRequestsForPharmacy(pharmacyId)).length;
    await c.profile.editProfile(scope, { address: KNOWN_ADDRESS }); // service still down
    expect(await admin().getPharmacy(pharmacyId)).toMatchObject({ locationStatus: 'not_yet_confirmed', address: { line1: KNOWN_ADDRESS.line1 } });
    c.faults.set('geocoding', 'none');
    c.clock.advanceMinutes(16);
    await retryGeocoding({ unscoped: c.db.unscoped, geocoder: c.geocoder, clock: c.clock, config: c.config, logger: c.logger });
    expect(await admin().getPharmacy(pharmacyId)).toMatchObject({ locationStatus: 'confirmed', verificationStatus: 'pending' });
    expect((await admin().listRequestsForPharmacy(pharmacyId)).length).toBe(countBefore);
  });

  it('a pharmacy whose address found no match can be corrected and then approved', async () => {
    c.faults.set('geocoding', 'unavailable');
    const { account, pharmacyId, requestId } = await registerNewPharmacy(c, { address: UNKNOWN_ADDRESS });
    c.faults.set('geocoding', 'none');
    c.clock.advanceMinutes(16);
    await retryGeocoding({ unscoped: c.db.unscoped, geocoder: c.geocoder, clock: c.clock, config: c.config, logger: c.logger });
    expect(await admin().getPharmacy(pharmacyId)).toMatchObject({ locationStatus: 'no_match' });
    await expect(c.verification.decide('adm_1', requestId, { decision: 'approve' })).rejects.toMatchObject({ code: 'conflict' });
    await c.profile.editProfile(createPharmacyScope(account.id, pharmacyId), { address: KNOWN_ADDRESS });
    await c.verification.decide('adm_1', requestId, { decision: 'approve' });
    expect((await admin().getPharmacy(pharmacyId))?.verificationStatus).toBe('verified');
  });
});

describe('resubmission and history (FR-021, FR-022)', () => {
  it('creates a resubmission request with a new document; the earlier rejection stays in the history; approval verifies', async () => {
    const p = await seededPharmacyByStaff(c, 'rejectedStaff');
    const scope = createPharmacyScope(p.ownerAccountId, p.id);
    const stored = c.storage.count();
    const view = await c.profile.resubmit(
      scope,
      { name: 'River Road Rx', phone: '(214) 555-0104', address: { line1: '15 River Rd', city: 'Lakeside', state: 'TX', postalCode: '75003' }, licenseNumber: 'PH-TX-100238', accessibility: 'no' },
      await c.documents.prepare(file()),
    );
    expect(view).toMatchObject({ verificationStatus: 'pending', latestRejectionReason: null });
    expect(c.storage.count()).toBe(stored + 1);
    const reqs = await admin().listRequestsForPharmacy(p.id);
    expect(reqs).toHaveLength(2);
    const old = reqs.find((r) => r.kind === 'registration')!;
    expect(old).toMatchObject({ status: 'rejected' });
    expect(old.reason).toMatch(/could not be confirmed/);
    const resub = reqs.find((r) => r.kind === 'resubmission')!;
    const details = await c.verification.open('adm_1', resub.id);
    expect(details.registryResult).toBe('found');
    expect(details.history).toHaveLength(1);
    await c.verification.decide('adm_1', resub.id, { decision: 'approve' });
    expect(await admin().getPharmacy(p.id)).toMatchObject({ verificationStatus: 'verified', accessibilityReviewed: 'no' });
  });

  it('a failed resubmission leaves no extra stored document', async () => {
    const p = await seededPharmacyByStaff(c, 'rejectedStaff');
    const scope = createPharmacyScope(p.ownerAccountId, p.id);
    const stored = c.storage.count();
    const doc = await c.documents.prepare(file());
    await expect(
      c.profile.resubmit(scope, { name: 'x', phone: '(214) 555-0104', address: UNKNOWN_ADDRESS, licenseNumber: 'PH-TX-100238', accessibility: 'no' }, doc),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(c.storage.count()).toBe(stored);
  });
});
