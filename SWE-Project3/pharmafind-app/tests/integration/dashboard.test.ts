import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VerificationRequest } from '@/data/db/entities';
import { csvOf } from '../helpers/fixtures';
import { scopeOfStaff, seededPharmacyByStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

type Staff = 'verifiedStaff' | 'verifiedStaff2' | 'pendingStaff' | 'rejectedStaff';
const dash = async (s: Staff = 'verifiedStaff') => c.dashboard.dashboard(await scopeOfStaff(c, s));
const csv = async (text: string, s: Staff = 'verifiedStaff') =>
  c.feedImport.importContent(await scopeOfStaff(c, s), { source: 'csv', content: text, fileName: 'a.csv', declaredType: 'text/csv' });

/** First verification of the rejected pharmacy through a resubmission, decided `hoursAgo` hours before now. */
async function verifyRejectedThroughResubmission(hoursAgo: number) {
  const pharmacy = await seededPharmacyByStaff(c, 'rejectedStaff');
  const scope = await scopeOfStaff(c, 'rejectedStaff');
  const decidedAt = new Date(c.clock.now().getTime() - hoursAgo * 3_600_000);
  const req: VerificationRequest = {
    id: 'req_resub', pharmacyId: pharmacy.id, kind: 'resubmission', status: 'pending', submittedAt: decidedAt,
    submission: { name: pharmacy.name, phone: pharmacy.phone, contactEmail: null, address: pharmacy.address, licenseNumber: pharmacy.licenseNumber, accessibility: 'yes' },
    currentReviewedAccessibility: null, requestedAccessibility: null, documentId: null, registryResult: null, decidedBy: null, decidedAt: null,
    reason: null, overrideReason: null, revokedBy: null, revokedAt: null, revokeReason: null, version: 1,
  };
  await c.db.scoped.submitChange(scope, { expectedVersion: pharmacy.version, patch: { verificationStatus: 'pending' }, newRequest: req });
  const out = await c.db.unscoped.forActor('admin:t').decide({
    requestId: req.id, expectedRequestVersion: 1, requestPatch: { status: 'approved', decidedAt, decidedBy: 'admin:t' },
    pharmacyPatch: { verificationStatus: 'verified', verifiedAt: decidedAt }, auditAction: 'approve',
  });
  expect(out.kind).toBe('ok');
  return decidedAt;
}

describe('dashboard freshness (US4, FR-018 to FR-020a)', () => {
  it('shows the time and source of the last update for manual, CSV and feed updates', async () => {
    let d = await dash();
    expect(d.freshness).toMatchObject({ state: 'fresh', source: 'manual' });
    c.clock.advanceMinutes(10);
    await csv(csvOf([['PF-000101', '1', '1.00']]));
    d = await dash();
    expect(d.freshness).toMatchObject({ state: 'fresh', source: 'csv', referenceTime: c.clock.now().toISOString() });
    c.clock.advanceMinutes(10);
    await c.feedImport.importContent(await scopeOfStaff(c, 'verifiedStaff'), { source: 'feed', content: csvOf([['PF-000101', '2', '2.00']]), fileName: null });
    d = await dash();
    expect(d.freshness).toMatchObject({ source: 'feed', referenceTime: c.clock.now().toISOString() });
    c.clock.advanceMinutes(10);
    await c.listings.save(await scopeOfStaff(c, 'verifiedStaff'), 'PF-000103', { stock: '1', price: '1.00' });
    expect((await dash()).freshness.source).toBe('manual');
  });

  it('is Fresh at exactly 24 hours and Out of date just over, stated in text', async () => {
    c.clock.advanceMinutes(22 * 60); // the seeded update is 2 hours old: 24 hours exactly
    expect((await dash()).freshness.state).toBe('fresh');
    c.clock.advanceMinutes(1);
    const d = await dash();
    expect(d.freshness.state).toBe('out_of_date');
    expect(d.freshness.text).toMatch(/^Out of date/);
  });

  it('a rejected file, an import with no valid rows and a failed attempt do not move the time', async () => {
    const t0 = (await dash()).freshness.referenceTime;
    c.clock.advanceMinutes(30);
    await csv('nonsense');
    await csv(csvOf([['PF-999999', '1', '1.00']]));
    const spy = vi.spyOn(c.db.dataAccess, 'commitImport').mockRejectedValueOnce(new Error('boom'));
    await csv(csvOf([['PF-000101', '1', '1.00']]));
    spy.mockRestore();
    expect((await dash()).freshness.referenceTime).toBe(t0);
  });

  it('a never-updated pharmacy is measured from its first verification, also when first verified through a resubmission', async () => {
    const decidedAt = await verifyRejectedThroughResubmission(1);
    let d = await dash('rejectedStaff');
    expect(d.freshness).toMatchObject({ state: 'never_updated_since_verified', referenceTime: decidedAt.toISOString(), source: null });
    c.clock.advanceMinutes(24 * 60);
    d = await dash('rejectedStaff');
    expect(d.freshness.state).toBe('out_of_date');
  });

  it('a pharmacy that is not verified and has no update says so in text', async () => {
    const d = await dash('rejectedStaff');
    expect(d.freshness).toMatchObject({ state: 'not_verified', referenceTime: null });
    expect(d.freshness.text).toMatch(/not verified/);
    expect(d.verificationStatus).toBe('rejected');
  });

  it('shows the latest finished CSV and feed summaries, with a failed attempt beside (not instead of) the last finished one', async () => {
    await csv(csvOf([['PF-000101', '1', '1.00'], ['PF-000102', '1', 'x']]));
    const spy = vi.spyOn(c.db.dataAccess, 'commitImport').mockRejectedValueOnce(new Error('boom'));
    await csv(csvOf([['PF-000101', '5', '5.00']]));
    spy.mockRestore();
    const d = await dash();
    expect(d.latestCsvImport).toMatchObject({ outcome: 'accepted_with_rejections', rowsAccepted: 1, rowsRejected: 1 });
    expect(d.latestFailedCsvImport).toMatchObject({ status: 'failed' });
    expect(d.latestFeedImport).toBeNull();
    expect(d.pharmacyId).toBeTruthy();
  });

  it('shows the latest feed attempt for a pharmacy with an enabled feed', async () => {
    const d = await dash('verifiedStaff2');
    expect(d.feed).toMatchObject({ configured: true, enabled: true, address: 'https://pos.demo/feeds/lakeside', intervalMinutes: 60, lastPull: null });
    expect(JSON.stringify(d.feed)).not.toMatch(/cipher/i);
  });
});

describe('preview as consumers see it (FR-021)', () => {
  it('shows stock status text, price with two decimals, presentation, Rx label and the one pharmacy-level time', async () => {
    const p = await c.dashboard.preview(await scopeOfStaff(c, 'verifiedStaff'));
    expect(p).toMatchObject({ visibleToConsumers: true, verified: true, notVisibleReason: null, stale: false });
    const out = p.listings.find((l) => l.catalogId === 'PF-000104')!;
    expect(out).toMatchObject({ stockStatus: 'Out of stock', price: '3.50', dosageForm: 'tablet', strength: '500 mg', packSize: '16 tablets', prescriptionLabel: 'Available without a prescription' });
    const rx = p.listings.find((l) => l.catalogId === 'PF-000201')!;
    expect(rx).toMatchObject({ stockStatus: 'In stock', price: '14.00', prescriptionOnly: true, prescriptionLabel: 'Prescription only' });
    expect(Object.keys(p.listings[0] ?? {})).not.toContain('updatedAt'); // one pharmacy-level time, no per-listing time
    expect(p.lastSuccessfulUpdate).toBe((await dash()).freshness.referenceTime);
  });

  it('says the listings are not visible, and why, for pending and rejected pharmacies', async () => {
    const pending = await c.dashboard.preview(await scopeOfStaff(c, 'pendingStaff'));
    expect(pending).toMatchObject({ visibleToConsumers: false, verified: false });
    expect(pending.notVisibleReason).toMatch(/waiting for an administrator/);
    expect(pending.listings).toHaveLength(3);
    const rejected = await c.dashboard.preview(await scopeOfStaff(c, 'rejectedStaff'));
    expect(rejected.notVisibleReason).toMatch(/rejected/);
  });

  it('labels all listings out of date after 24 hours', async () => {
    c.clock.advanceMinutes(25 * 60);
    expect((await c.dashboard.preview(await scopeOfStaff(c, 'verifiedStaff'))).stale).toBe(true);
  });

  it('excludes a discontinued product from the consumer shape and lists it separately', async () => {
    const scope = await scopeOfStaff(c, 'verifiedStaff');
    await c.db.dataAccess.upsertListing(scope, { catalogId: 'PF-000204', stock: 3, priceCents: 700, syncIfChanged: null });
    c.drugReference.setVersion(2);
    await c.refresh.run();
    const p = await c.dashboard.preview(scope);
    expect(p.listings.map((l) => l.catalogId)).not.toContain('PF-000204');
    expect(p.excluded).toEqual([{ catalogId: 'PF-000204', brandName: 'Lipitrol', reason: expect.stringMatching(/discontinued/) }]);
  });

  it('shows the presentation in the catalog even after the reference changes it', async () => {
    c.drugReference.setVersion(2);
    await c.refresh.run();
    const p = await c.dashboard.preview(await scopeOfStaff(c, 'verifiedStaff2'));
    expect(p.listings.find((l) => l.catalogId === 'PF-000115')).toBeTruthy();
  });
});
