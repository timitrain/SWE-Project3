import { beforeEach, describe, expect, it } from 'vitest';
import { coordsOf, INSIDE } from '../helpers/public';
import { scopeOfStaff, seededPharmacyByStaff, verifiedPharmacyIds } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
let ids: Record<string, string>;
beforeEach(async () => {
  c = await createTestContainer();
  ids = await verifiedPharmacyIds(c);
});

const item = (staff: string, catalogId: string) => ({ pharmacyId: ids[staff]!, catalogId });
const cmp = (items: Array<{ pharmacyId: string; catalogId: string }>, purpose: 'select' | 'view' = 'view', origin?: ReturnType<typeof coordsOf>) =>
  c.compare.compare({ items, purpose, origin });

describe('compare (US4, FR-024, FR-026, research R-07)', () => {
  it('allows two to four results of the same medicine and builds each from current data', async () => {
    const two = await cmp([item('verifiedStaff', 'PF-000101'), item('verifiedStaff2', 'PF-000101')]);
    expect(two.medicine).toBe('ibuprofen');
    expect(two.items).toHaveLength(2);
    expect(two.items[0]).toMatchObject({ name: 'Main Street Pharmacy', verifiedBadge: 'Verified pharmacy', line: { price: '4.99', strength: '200 mg', stockStatus: 'In stock' } });
    expect(two.items[1]?.stale).toBe(true); // Oak is 30 hours stale
    const four = await cmp([item('verifiedStaff', 'PF-000101'), item('verifiedStaff', 'PF-000102'), item('verifiedStaff2', 'PF-000101'), item('verifiedStaff3', 'PF-000101')]);
    expect(four.items).toHaveLength(4);
  });

  it('refuses a fifth result with compare_too_many, naming the maximum', async () => {
    const five = [item('verifiedStaff', 'PF-000101'), item('verifiedStaff', 'PF-000102'), item('verifiedStaff2', 'PF-000101'), item('verifiedStaff3', 'PF-000101'), item('verifiedStaff4', 'PF-000102')];
    await expect(cmp(five, 'select')).rejects.toMatchObject({ code: 'compare_too_many', message: expect.stringContaining('at most 4') });
    await expect(cmp(five, 'view')).rejects.toMatchObject({ code: 'compare_too_many' });
  });

  it('one result is refused for view but allowed for select', async () => {
    await expect(cmp([item('verifiedStaff', 'PF-000101')], 'view')).rejects.toMatchObject({ code: 'compare_too_few', message: expect.stringMatching(/at least two/) });
    expect((await cmp([item('verifiedStaff', 'PF-000101')], 'select')).items).toHaveLength(1);
  });

  it('refuses a different generic name, saying only the same medicine can be compared', async () => {
    // PF-000104 is paracetamol (Calmol); PF-000101 is ibuprofen (Painease)
    await expect(cmp([item('verifiedStaff', 'PF-000101'), item('verifiedStaff3', 'PF-000104')], 'select')).rejects.toMatchObject({
      code: 'compare_different_medicine',
      message: expect.stringMatching(/same medicine/),
    });
  });

  it('refuses the same result twice', async () => {
    await expect(cmp([item('verifiedStaff', 'PF-000101'), item('verifiedStaff', 'PF-000101')], 'select')).rejects.toMatchObject({ code: 'compare_duplicate' });
  });

  it('allows different presentations of one medicine and labels each with its own presentation', async () => {
    const r = await cmp([item('verifiedStaff', 'PF-000101'), item('verifiedStaff', 'PF-000102')]);
    expect(r.items.map((i) => [i.line.dosageForm, i.line.strength, i.line.packSize, i.line.price])).toEqual([
      ['tablet', '200 mg', '24 tablets', '4.99'],
      ['tablet', '400 mg', '24 tablets', '7.99'],
    ]);
  });

  it('refuses an item that is no longer available: pharmacy revoked, stock zero, product discontinued, never listed', async () => {
    const oak = await seededPharmacyByStaff(c, 'verifiedStaff2');
    const [approved] = (await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(oak.id)).filter((r) => r.status === 'approved');
    await c.db.unscoped.forActor('admin:t').revoke({ pharmacyId: oak.id, expectedPharmacyVersion: oak.version, requestId: approved!.id, pharmacyPatch: { verificationStatus: 'rejected', latestRejectionReason: 'x' }, requestPatch: { revokedBy: 'admin:t', revokedAt: c.clock.now(), revokeReason: 'x' } });
    await expect(cmp([item('verifiedStaff', 'PF-000101'), item('verifiedStaff2', 'PF-000101')])).rejects.toMatchObject({ code: 'compare_item_unavailable' });
    await c.listings.save(await scopeOfStaff(c, 'verifiedStaff3'), 'PF-000101', { stock: '0', price: '5.49' });
    await expect(cmp([item('verifiedStaff', 'PF-000101'), item('verifiedStaff3', 'PF-000101')])).rejects.toMatchObject({ code: 'compare_item_unavailable' });
    await expect(cmp([item('verifiedStaff', 'PF-000101'), item('verifiedStaff4', 'PF-000101')])).rejects.toMatchObject({ code: 'compare_item_unavailable' }); // Ridge never listed it
    c.drugReference.setVersion(2);
    await c.refresh.run();
    await expect(cmp([item('verifiedStaff3', 'PF-000110'), item('verifiedStaff', 'PF-000107')])).rejects.toMatchObject({ code: 'compare_item_unavailable' }); // discontinued
  });

  it('distances appear only when the origin carries coordinates', async () => {
    const withCoords = await cmp([item('verifiedStaff', 'PF-000101'), item('verifiedStaff2', 'PF-000101')], 'view', coordsOf(INSIDE));
    for (const i of withCoords.items) expect(i.distanceText).toMatch(/miles?$/);
    const without = await cmp([item('verifiedStaff', 'PF-000101'), item('verifiedStaff2', 'PF-000101')]);
    for (const i of without.items) expect(i).toMatchObject({ distanceMiles: null, distanceText: null });
  });

  it('always shows current data and keeps no selection between requests', async () => {
    const before = await cmp([item('verifiedStaff', 'PF-000101'), item('verifiedStaff2', 'PF-000101')]);
    await c.listings.save(await scopeOfStaff(c, 'verifiedStaff'), 'PF-000101', { stock: '40', price: '5.55' });
    const after = await cmp([item('verifiedStaff', 'PF-000101'), item('verifiedStaff2', 'PF-000101')]);
    expect(before.items[0]?.line.price).toBe('4.99');
    expect(after.items[0]?.line.price).toBe('5.55');
    expect(Object.keys(c.compare)).toEqual(['d']);
  });
});
