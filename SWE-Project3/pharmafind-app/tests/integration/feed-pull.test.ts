import { beforeEach, describe, expect, it } from 'vitest';
import { csvOf } from '../helpers/fixtures';
import { scopeOfStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

const LAKESIDE = 'https://pos.demo/feeds/lakeside';
type Staff = 'verifiedStaff' | 'verifiedStaff2' | 'pendingStaff';
const listing = async (id: string, staff: Staff = 'verifiedStaff2') => c.db.dataAccess.getListing(await scopeOfStaff(c, staff), id);
const lastUpdate = async (staff: Staff = 'verifiedStaff2') => (await c.db.dataAccess.latestCountingSync(await scopeOfStaff(c, staff)))?.at.getTime();
const settings = async (staff: Staff = 'verifiedStaff2') => c.db.dataAccess.getFeedSettings(await scopeOfStaff(c, staff));

describe('scheduled feed pulls (US3, FR-014, FR-015)', () => {
  it('pulls only due enabled feeds and updates listings through Feed Import', async () => {
    const r = await c.scheduler.runJob('pull-feeds');
    expect(r.summary).toMatchObject({ due: 1, succeeded: 1, failed: 0 });
    expect(await listing('PF-000101')).toMatchObject({ stock: 40, priceCents: 499 }); // feed value replaced 15 / 5.29
    expect(await listing('PF-000104')).toMatchObject({ stock: 25, priceCents: 350 }); // product the pharmacy did not list is added
    const s = await settings();
    expect(s?.lastPull).toMatchObject({ outcome: 'succeeded' });
    expect(s?.nextPullAt?.getTime()).toBe(c.clock.now().getTime() + 60 * 60_000);
    const d = await c.dashboard.dashboard(await scopeOfStaff(c, 'verifiedStaff2'));
    expect(d.latestFeedImport).toMatchObject({ source: 'feed', outcome: 'accepted_fully' });
    expect(d.feed.lastPull?.outcome).toBe('succeeded');
    // not due again until the interval passes
    expect((await c.scheduler.runJob('pull-feeds')).summary).toMatchObject({ due: 0 });
    c.clock.advanceMinutes(61);
    expect((await c.scheduler.runJob('pull-feeds')).summary).toMatchObject({ due: 1, succeeded: 1 });
  });

  it('an accepted pull counts as an update even when every value matches, and moves the time', async () => {
    await c.scheduler.runJob('pull-feeds');
    const t1 = await lastUpdate();
    c.clock.advanceMinutes(61);
    await c.scheduler.runJob('pull-feeds'); // identical values
    expect(await lastUpdate()).toBeGreaterThan(t1!);
    expect((await c.dashboard.dashboard(await scopeOfStaff(c, 'verifiedStaff2'))).freshness).toMatchObject({ state: 'fresh', source: 'feed' });
  });

  it('the feed overwrites a manual change to a product it reports and leaves unreported products alone (US1 scenarios 8 and 9)', async () => {
    const scope = await scopeOfStaff(c, 'verifiedStaff2');
    await c.listings.save(scope, 'PF-000101', { stock: '1', price: '1.00' }); // reported by the feed
    await c.listings.save(scope, 'PF-000117', { stock: '77', price: '7.77' }); // not reported
    await c.scheduler.runJob('pull-feeds');
    expect(await listing('PF-000101')).toMatchObject({ stock: 40, priceCents: 499 });
    expect(await listing('PF-000117')).toMatchObject({ stock: 77, priceCents: 777 });
  });

  it.each([
    ['unavailable', () => c.faults.set('pos-feed', 'unavailable')],
    ['slow', () => c.faults.set('pos-feed', 'slow')],
    ['refused', () => c.posFeed.setOverride(LAKESIDE, null)],
  ])('a pull that fails (%s) keeps listings, records the failure and does not move the time', async (kind, arrange) => {
    const t0 = await lastUpdate();
    const before = (await c.listings.list(await scopeOfStaff(c, 'verifiedStaff2'))).listings;
    if (kind === 'refused') {
      const scope = await scopeOfStaff(c, 'verifiedStaff2');
      const cur = await c.db.dataAccess.getFeedSettings(scope);
      await c.db.dataAccess.saveFeedSettings(scope, { ...cur!, address: 'https://pos.demo/feeds/refuses-key' });
    } else arrange();
    c.clock.advanceMinutes(5);
    const r = await c.scheduler.runJob('pull-feeds');
    expect(r.summary).toMatchObject({ due: 1, succeeded: 0, failed: 1 });
    expect((await c.listings.list(await scopeOfStaff(c, 'verifiedStaff2'))).listings).toEqual(before);
    expect(await lastUpdate()).toBe(t0);
    expect((await settings())?.lastPull).toMatchObject({ outcome: 'failed' });
    const d = await c.dashboard.dashboard(await scopeOfStaff(c, 'verifiedStaff2'));
    expect(d.latestFailedFeedImport).toMatchObject({ status: 'failed' });
    expect(d.feed.lastPull?.outcome).toBe('failed');
  });

  it('wrong-format data is rejected entirely: listings kept, shown as a failed attempt', async () => {
    const scope = await scopeOfStaff(c, 'verifiedStaff2');
    const cur = await c.db.dataAccess.getFeedSettings(scope);
    await c.db.dataAccess.saveFeedSettings(scope, { ...cur!, address: 'https://pos.demo/feeds/wrong-format' });
    const t0 = await lastUpdate();
    const before = (await c.listings.list(scope)).listings;
    c.clock.advanceMinutes(1);
    expect((await c.scheduler.runJob('pull-feeds')).summary).toMatchObject({ failed: 1 });
    expect((await c.listings.list(scope)).listings).toEqual(before);
    expect(await lastUpdate()).toBe(t0);
    expect((await settings())?.lastPull?.outcome).toBe('non_conforming');
    const imp = (await c.db.dataAccess.latestImports(scope)).feed.finished;
    expect(imp).toMatchObject({ outcome: 'rejected_entirely', source: 'feed' });
    expect(imp?.rejections[0]?.code).toBe('header_invalid');
  });

  it('a feed with some bad rows saves the good rows and rejects the others with the same codes as a CSV', async () => {
    const scope = await scopeOfStaff(c, 'verifiedStaff2');
    const cur = await c.db.dataAccess.getFeedSettings(scope);
    await c.db.dataAccess.saveFeedSettings(scope, { ...cur!, address: 'https://pos.demo/feeds/bad-rows' });
    c.clock.advanceMinutes(1);
    await c.scheduler.runJob('pull-feeds');
    const imp = (await c.db.dataAccess.latestImports(scope)).feed.finished!;
    expect(imp.outcome).toBe('accepted_with_rejections');
    const codes = imp.rejections.map((r) => r.code).sort();
    expect(codes).toEqual(['bad_price', 'bad_stock', 'duplicate_in_file', 'duplicate_in_file', 'unknown_product']);
    expect((await listing('PF-000101'))?.stock).toBe(10);
    expect((await listing('PF-000104'))?.stock).toBeUndefined();
  });

  it('a pull for A never writes B listings, and a feed carrying B pharmacy_id is rejected entirely', async () => {
    const a = await scopeOfStaff(c, 'verifiedStaff2');
    const b = await scopeOfStaff(c, 'verifiedStaff');
    const bBefore = (await c.listings.list(b)).listings;
    await c.scheduler.runJob('pull-feeds');
    expect((await c.listings.list(b)).listings).toEqual(bBefore);
    // content naming B, served to A's feed
    c.posFeed.setOverride(LAKESIDE, csvOf([['PF-000101', '1', '1.00', b.pharmacyId]], 'catalog_id,stock,price,pharmacy_id'));
    c.clock.advanceMinutes(61);
    const before = (await c.listings.list(a)).listings;
    await c.scheduler.runJob('pull-feeds');
    expect((await c.listings.list(a)).listings).toEqual(before);
    expect((await c.listings.list(b)).listings).toEqual(bBefore);
    expect((await c.db.dataAccess.latestImports(a)).feed.finished?.rejections[0]?.code).toBe('pharmacy_mismatch');
  });

  it('a feed pull and a CSV upload at the same time are each applied whole', async () => {
    const scope = await scopeOfStaff(c, 'verifiedStaff2');
    const [csv] = await Promise.all([
      c.feedImport.importContent(scope, { source: 'csv', content: csvOf([['PF-000117', '5', '5.00'], ['PF-000118', '6', '6.00']]), fileName: 'a.csv', declaredType: 'text/csv' }),
      c.scheduler.runJob('pull-feeds'),
    ]);
    expect(csv.kind).toBe('finished');
    expect(await listing('PF-000117')).toMatchObject({ stock: 5, priceCents: 500 });
    expect(await listing('PF-000118')).toMatchObject({ stock: 6, priceCents: 600 });
    expect(await listing('PF-000101')).toMatchObject({ stock: 40, priceCents: 499 });
  });

  it('disabled feeds are not pulled; a pulled feed after an accepted pull cancels a pending stale alert', async () => {
    const scope = await scopeOfStaff(c, 'verifiedStaff2');
    await c.db.staleAlerts.createIfAbsent({ id: 'sal_p', pharmacyId: scope.pharmacyId, periodKey: 'k', status: 'pending', attempts: 0, notificationId: null, createdAt: c.clock.now(), sentAt: null });
    await c.scheduler.runJob('pull-feeds');
    expect((await c.db.staleAlerts.get('sal_p'))?.status).toBe('cancelled');
    await c.feedSettings.disable(scope);
    c.clock.advanceMinutes(120);
    expect((await c.scheduler.runJob('pull-feeds')).summary).toMatchObject({ due: 0 });
  });
});
