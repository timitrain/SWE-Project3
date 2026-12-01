import { beforeEach, describe, expect, it } from 'vitest';
import { POST } from '@/app/api/public/search/route';
import { publicPost, searchBody } from '../helpers/public';
import { body } from '../helpers/request-builder';
import { scopeOfStaff, seededPharmacyByStaff } from '../helpers/scenarios';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

const names = async (term: string) => (await c.search.search(searchBody({ term }) as never)).pharmacies.map((p) => p.name);
const admin = () => c.db.unscoped.forActor('admin:t');

describe('status changes show on the very next search (FR-011, the 1 to 2 minute rule)', () => {
  it('an approved pharmacy appears on the next search', async () => {
    expect(await names('calmol')).not.toContain('Harbor Health Pharmacy'); // pending, lists PF-000104
    const harbor = await seededPharmacyByStaff(c, 'pendingStaff');
    const [req] = (await admin().listRequestsForPharmacy(harbor.id)).filter((r) => r.status === 'pending');
    const out = await admin().decide({ requestId: req!.id, expectedRequestVersion: req!.version, requestPatch: { status: 'approved', decidedAt: c.clock.now(), decidedBy: 'admin:t' }, pharmacyPatch: { verificationStatus: 'verified', verifiedAt: c.clock.now() }, auditAction: 'approve' });
    expect(out.kind).toBe('ok');
    expect(await names('calmol')).toContain('Harbor Health Pharmacy');
  });

  it('a revoked, rejected or edited-back-to-pending pharmacy disappears on the next search', async () => {
    expect(await names('painease')).toEqual(expect.arrayContaining(['Main Street Pharmacy', 'Oak Avenue Drugs', 'Birch Lane Pharmacy']));
    // revoked
    const oak = await seededPharmacyByStaff(c, 'verifiedStaff2');
    const [approved] = (await admin().listRequestsForPharmacy(oak.id)).filter((r) => r.status === 'approved');
    const out = await admin().revoke({ pharmacyId: oak.id, expectedPharmacyVersion: oak.version, requestId: approved!.id, pharmacyPatch: { verificationStatus: 'rejected', latestRejectionReason: 'x' }, requestPatch: { revokedBy: 'admin:t', revokedAt: c.clock.now(), revokeReason: 'x' } });
    expect(out.kind).toBe('ok');
    expect(await names('painease')).not.toContain('Oak Avenue Drugs');
    // edited back to pending (contact details change on a verified pharmacy)
    const main = await seededPharmacyByStaff(c, 'verifiedStaff');
    await c.db.scoped.submitChange(await scopeOfStaff(c, 'verifiedStaff'), { expectedVersion: main.version, patch: { verificationStatus: 'pending' } });
    expect(await names('painease')).not.toContain('Main Street Pharmacy');
    // rejected
    const birch = await seededPharmacyByStaff(c, 'verifiedStaff3');
    await c.db.scoped.submitChange(await scopeOfStaff(c, 'verifiedStaff3'), { expectedVersion: birch.version, patch: { verificationStatus: 'rejected' } });
    expect(await names('painease')).not.toContain('Birch Lane Pharmacy');
  });

  it('a product discontinued by the refresh stops appearing, a stock of zero hides a listing and a restock shows it again', async () => {
    expect(await names('cetirex')).toContain('Birch Lane Pharmacy');
    c.drugReference.setVersion(2);
    await c.refresh.run();
    expect((await c.search.search(searchBody({ term: 'cetirex' }) as never)).outcome).toBe('no_product_match');
    const scope = await scopeOfStaff(c, 'verifiedStaff');
    await c.listings.save(scope, 'PF-000107', { stock: '0', price: '6.25' });
    expect(await names('allerclear')).not.toContain('Main Street Pharmacy');
    await c.listings.save(scope, 'PF-000107', { stock: '5', price: '6.25' });
    expect(await names('allerclear')).toContain('Main Street Pharmacy');
  });

  it('every response is uncached and moving the demo clock by 2 minutes changes nothing about who appears', async () => {
    const res = await publicPost(POST as never, '/api/public/search', searchBody({ term: 'painease' }));
    expect(res.headers.get('cache-control')).toBe('no-store');
    const before = (await body<{ pharmacies: Array<{ pharmacyId: string }> }>(res)).pharmacies.map((p) => p.pharmacyId);
    c.clock.advanceMinutes(2);
    const after = (await body<{ pharmacies: Array<{ pharmacyId: string }> }>(await publicPost(POST as never, '/api/public/search', searchBody({ term: 'painease' }), { ip: '10.0.0.2' }))).pharmacies.map((p) => p.pharmacyId);
    expect(after).toEqual(before);
  });
});
