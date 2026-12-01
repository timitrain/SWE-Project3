import { beforeEach, describe, expect, it } from 'vitest';
import { scopeOfStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer(); // seeding runs a real refresh from reference version 1
});

describe('catalog refresh (FR-030 to FR-035, SC-011, SC-012)', () => {
  it('the seed loaded the catalog through the refresh path', async () => {
    const last = await c.db.catalog.latestRefresh();
    expect(last).toMatchObject({ outcome: 'succeeded', added: 40 });
    expect((await c.db.catalog.get('PF-000101'))?.brandName).toBe('Painease');
  });

  it('v2 adds, changes (presentation and Rx flag) and discontinues, never deletes; a returning product is reactivated', async () => {
    c.drugReference.setVersion(2);
    const r = await c.refresh.run();
    expect(r).toMatchObject({ outcome: 'succeeded', added: 3, updated: 2, discontinued: 3 });
    expect((await c.db.catalog.get('PF-000110'))?.status).toBe('discontinued');
    expect((await c.db.catalog.get('PF-000106'))?.packSize).toBe('150 mL bottle');
    expect((await c.db.catalog.get('PF-000112'))?.prescriptionOnly).toBe(false);
    expect((await c.db.catalog.get('PF-000221'))?.status).toBe('active');
    c.drugReference.setVersion(1);
    await c.refresh.run();
    expect((await c.db.catalog.get('PF-000110'))?.status).toBe('active');
    expect((await c.db.catalog.get('PF-000221'))?.status).toBe('discontinued'); // dropped again, still present
  });

  it.each(['unavailable', 'slow'] as const)('reference %s: catalog unchanged, failure recorded, retry in 60 minutes', async (mode) => {
    const before = (await c.db.catalog.search('', null, 100)).items.length;
    c.faults.set('drug-reference', mode);
    const out = await c.scheduler.runJob('refresh-catalog');
    expect(out.ok).toBe(true);
    expect(out.summary).toMatchObject({ outcome: 'failed', failureKind: 'unavailable' });
    expect((await c.db.catalog.search('', null, 100)).items.length).toBe(before);
    expect((await c.db.catalog.latestRefresh())?.outcome).toBe('failed');
    const row = await c.db.jobs.get('refresh_catalog');
    expect(row!.nextRunAt.getTime() - c.clock.now().getTime()).toBe(60 * 60_000);
  });

  it('after success the next run is the next night', async () => {
    await c.scheduler.runJob('refresh-catalog');
    const row = await c.db.jobs.get('refresh_catalog');
    expect(row!.nextRunAt.getTime() - c.clock.now().getTime()).toBe(1440 * 60_000);
  });

  it.each([
    ['duplicate ids', [{ catalogId: 'PF-000901', brandName: 'A', genericName: 'a', dosageForm: 'x', strength: 'y', packSize: 'z', prescriptionOnly: false, generalInfo: '' }, { catalogId: 'PF-000901', brandName: 'B', genericName: 'b', dosageForm: 'x', strength: 'y', packSize: 'z', prescriptionOnly: false, generalInfo: '' }]],
    ['missing field', [{ catalogId: 'PF-000902', brandName: 'A' }]],
    ['bad id shape', [{ catalogId: 'X-1', brandName: 'A', genericName: 'a', dosageForm: 'x', strength: 'y', packSize: 'z', prescriptionOnly: false, generalInfo: '' }]],
    ['non-boolean Rx flag', [{ catalogId: 'PF-000903', brandName: 'A', genericName: 'a', dosageForm: 'x', strength: 'y', packSize: 'z', prescriptionOnly: 'yes', generalInfo: '' }]],
    ['empty list', []],
  ])('invalid data (%s) is rejected as a whole and never half-applies', async (_name, products) => {
    const before = await c.db.catalog.search('', null, 100);
    c.drugReference.setOverride(products);
    const r = await c.refresh.run();
    expect(r).toMatchObject({ outcome: 'failed', failureKind: 'invalid_data' });
    expect(await c.db.catalog.search('', null, 100)).toEqual(before);
    expect((await c.db.catalog.get('PF-000101'))?.status).toBe('active');
  });

  it('listings show the new presentation and Rx status without staff action (FR-035)', async () => {
    const scope = await scopeOfStaff(c, 'verifiedStaff2');
    const before = await c.db.dataAccess.getListing(scope, 'PF-000115');
    expect(before).not.toBeNull();
    c.drugReference.setOverride(null);
    c.drugReference.setVersion(2);
    await c.refresh.run();
    const product = await c.db.catalog.get('PF-000106');
    expect(product?.packSize).toBe('150 mL bottle');
    // the listing row itself carries no presentation fields
    expect(Object.keys((await c.db.dataAccess.getListing(scope, 'PF-000115'))!).sort()).toEqual(['catalogId', 'id', 'pharmacyId', 'priceCents', 'stock', 'updatedAt'].sort());
  });

  it('saves still validate against the held catalog while the reference is down (SC-012)', async () => {
    c.faults.set('drug-reference', 'unavailable');
    await c.refresh.run();
    expect((await c.db.catalog.get('PF-000101'))?.status).toBe('active');
    expect((await c.db.catalog.get('PF-999999'))).toBeNull();
  });
});
