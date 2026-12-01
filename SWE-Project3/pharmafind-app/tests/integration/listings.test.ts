import { beforeEach, describe, expect, it } from 'vitest';
import { scopeOfStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

const save = async (staff: 'verifiedStaff' | 'pendingStaff' | 'rejectedStaff' | 'verifiedStaff2', catalogId: string, stock: string, price: string) =>
  c.listings.save(await scopeOfStaff(c, staff), catalogId, { stock, price });

describe('manual entry (US1, FR-001 to FR-003a)', () => {
  it('adds a listing and saves values exactly (0.10 and 19.99 round trip), with a counting manual sync record', async () => {
    const r = await save('verifiedStaff', 'PF-000103', '12', '0.10');
    expect(r.changed).toBe(true);
    expect(r.listing).toMatchObject({ catalogId: 'PF-000103', stock: 12, price: '0.10' });
    expect(r.listing.product.brandName).toBe('Painease Extra');
    const r2 = await save('verifiedStaff', 'PF-000103', '12', '19.99');
    expect(r2.listing.price).toBe('19.99');
    const scope = await scopeOfStaff(c, 'verifiedStaff');
    const sync = await c.db.dataAccess.latestCountingSync(scope);
    expect(sync).toMatchObject({ source: 'manual', counts: true });
    expect(r2.lastSuccessfulUpdate).toBe(c.clock.now().toISOString());
  });

  it('identical values return changed:false and write no sync record', async () => {
    await save('verifiedStaff', 'PF-000103', '3', '5');
    c.clock.advanceMinutes(30);
    const again = await save('verifiedStaff', 'PF-000103', '3', '5.00');
    expect(again.changed).toBe(false);
    const sync = await c.db.dataAccess.latestCountingSync(await scopeOfStaff(c, 'verifiedStaff'));
    expect(sync!.at.getTime()).toBeLessThan(c.clock.now().getTime());
  });

  it('an invalid save changes nothing and names the field', async () => {
    const before = (await c.listings.list(await scopeOfStaff(c, 'verifiedStaff'))).listings.length;
    await expect(save('verifiedStaff', 'PF-000103', '-1', '5')).rejects.toMatchObject({ code: 'validation', fields: { stock: expect.stringMatching(/whole number/) } });
    await expect(save('verifiedStaff', 'PF-000103', '1', '3.999')).rejects.toMatchObject({ code: 'validation', fields: { price: expect.stringMatching(/two decimals/) } });
    expect((await c.listings.list(await scopeOfStaff(c, 'verifiedStaff'))).listings.length).toBe(before);
  });

  it('refuses an unknown product, and a discontinued one except stock 0 on an existing listing', async () => {
    await expect(save('verifiedStaff', 'PF-999999', '1', '1.00')).rejects.toMatchObject({ code: 'catalog_unknown' });
    c.drugReference.setVersion(2);
    await c.refresh.run(); // PF-000110 and PF-000204 become discontinued
    await expect(save('verifiedStaff', 'PF-000110', '5', '2.00')).rejects.toMatchObject({ code: 'product_discontinued' });
    // verifiedStaff2 has no PF-000204; verifiedStaff2 lists PF-000202 only. Use a product both lists then discontinue.
    const scope = await scopeOfStaff(c, 'verifiedStaff');
    await c.db.dataAccess.upsertListing(scope, { catalogId: 'PF-000204', stock: 9, priceCents: 700, syncIfChanged: null });
    const removed = await save('verifiedStaff', 'PF-000204', '0', '7.00');
    expect(removed.listing).toMatchObject({ stock: 0, discontinuedNotice: expect.stringMatching(/discontinued/) });
    await expect(save('verifiedStaff', 'PF-000204', '3', '7.00')).rejects.toMatchObject({ code: 'product_discontinued' });
  });

  it('flags a visible warning only when an enabled feed exists (FR-003a)', async () => {
    expect((await c.listings.list(await scopeOfStaff(c, 'verifiedStaff2'))).feedEnabled).toBe(true);
    expect((await c.listings.list(await scopeOfStaff(c, 'verifiedStaff'))).feedEnabled).toBe(false);
  });

  it('two simultaneous saves of one product leave one coherent value', async () => {
    await Promise.all([save('verifiedStaff', 'PF-000103', '1', '1.11'), save('verifiedStaff', 'PF-000103', '2', '2.22')]);
    const l = (await c.listings.list(await scopeOfStaff(c, 'verifiedStaff'))).listings.find((x) => x.catalogId === 'PF-000103')!;
    expect([`1|1.11`, `2|2.22`]).toContain(`${l.stock}|${l.price}`);
  });

  it('pending and rejected pharmacies can save too (FR-029)', async () => {
    expect((await save('pendingStaff', 'PF-000103', '4', '4.00')).changed).toBe(true);
    expect((await save('rejectedStaff', 'PF-000103', '4', '4.00')).changed).toBe(true);
  });

  it('listings show the catalog presentation and Rx status, never a copy', async () => {
    const { listings } = await c.listings.list(await scopeOfStaff(c, 'verifiedStaff'));
    const rx = listings.find((l) => l.catalogId === 'PF-000201')!;
    expect(rx.product).toMatchObject({ prescriptionOnly: true, dosageForm: 'tablet', strength: '10 mg', packSize: '30 tablets' });
  });

  it('a manual save cancels a pending stale alert (the update counts)', async () => {
    const scope = await scopeOfStaff(c, 'verifiedStaff2');
    const alert = await c.db.staleAlerts.createIfAbsent({ id: 'sal_1', pharmacyId: scope.pharmacyId, periodKey: 'k', status: 'pending', attempts: 0, notificationId: null, createdAt: c.clock.now(), sentAt: null });
    expect(alert.created).toBe(true);
    await save('verifiedStaff2', 'PF-000103', '1', '1.00');
    expect((await c.db.staleAlerts.get('sal_1'))?.status).toBe('cancelled');
  });
});
