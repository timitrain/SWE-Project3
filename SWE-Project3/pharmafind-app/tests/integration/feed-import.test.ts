import { beforeEach, describe, expect, it, vi } from 'vitest';
import { csvOf } from '../helpers/fixtures';
import { scopeOfStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer({ config: { maxCsvRows: 10_000 } });
});

const upload = async (text: string | Uint8Array, over: { staff?: 'verifiedStaff' | 'verifiedStaff2' | 'pendingStaff'; name?: string; type?: string } = {}) => {
  const scope = await scopeOfStaff(c, over.staff ?? 'verifiedStaff');
  return c.feedImport.importContent(scope, { source: 'csv', content: text, fileName: over.name ?? 'stock.csv', declaredType: over.type ?? 'text/csv' });
};
const listing = async (catalogId: string, staff: 'verifiedStaff' | 'verifiedStaff2' | 'pendingStaff' = 'verifiedStaff') =>
  c.db.dataAccess.getListing(await scopeOfStaff(c, staff), catalogId);
const lastUpdate = async (staff: 'verifiedStaff' | 'verifiedStaff2' = 'verifiedStaff') => (await c.db.dataAccess.latestCountingSync(await scopeOfStaff(c, staff)))?.at.getTime();

describe('CSV import through Feed Import (US2, FR-004 to FR-011)', () => {
  it('scenario 1: a file with only valid rows saves them all', async () => {
    c.clock.advanceMinutes(10);
    const r = await upload(csvOf([['PF-000101', '5', '4.50'], ['PF-000103', '9', '0.10'], ['PF-000111', '0', '19.99']]));
    expect(r.kind).toBe('finished');
    expect(r.import).toMatchObject({ outcome: 'accepted_fully', rowsAccepted: 3, rowsRejected: 0, countsAsUpdate: true, source: 'csv', status: 'finished', totalRows: 3 });
    expect(await listing('PF-000101')).toMatchObject({ stock: 5, priceCents: 450 });
    expect(await listing('PF-000103')).toMatchObject({ stock: 9, priceCents: 10 });
    expect(await listing('PF-000111')).toMatchObject({ stock: 0, priceCents: 1999 });
    expect(await lastUpdate()).toBe(c.clock.now().getTime());
    expect((await c.db.dataAccess.latestCountingSync(await scopeOfStaff(c, 'verifiedStaff')))?.source).toBe('csv');
  });

  it('scenario 2: valid rows are saved, bad rows rejected with a reason per row, never corrected', async () => {
    const r = await upload(
      csvOf([
        ['PF-000101', '7', '4.00'], //1 valid
        ['PF-000102', '5', '3.999'], //2 bad price
        ['PF-000104', '-2', '3.50'], //3 bad stock
        ['PF-999999', '1', '1.00'], //4 unknown
        ['PF-000107', '1', ''], //5 missing
        ['PF-000111', '3', '9.00'], //6 duplicate
        ['PF-000111', '4', '9.00'], //7 duplicate
        ['PF-000201', '1.5', '1.00'], //8 bad stock
        ['PF-000202', '1', '$5'], //9 bad price
        ['PF-000205', '1,2', '1.00'], //10 wrong cell count
        [' PF-000208', '1', '1.00'], //11 stray space
      ]),
    );
    expect(r.kind).toBe('finished');
    expect(r.import).toMatchObject({ outcome: 'accepted_with_rejections', rowsAccepted: 1, rowsRejected: 10, totalRows: 11 });
    const byRow = new Map(r.import.rejections.map((x) => [x.row, x]));
    expect(byRow.get(2)).toMatchObject({ code: 'bad_price', field: 'price' });
    expect(byRow.get(3)).toMatchObject({ code: 'bad_stock', field: 'stock' });
    expect(byRow.get(4)).toMatchObject({ code: 'unknown_product' });
    expect(byRow.get(5)).toMatchObject({ code: 'missing_field', field: 'price' });
    expect(byRow.get(6)).toMatchObject({ code: 'duplicate_in_file' });
    expect(byRow.get(7)).toMatchObject({ code: 'duplicate_in_file' });
    expect(byRow.get(8)).toMatchObject({ code: 'bad_stock' });
    expect(byRow.get(9)).toMatchObject({ code: 'bad_price' });
    expect(byRow.get(10)).toMatchObject({ code: 'column_count' });
    expect(byRow.get(11)).toMatchObject({ code: 'bad_catalog_id' });
    expect([...byRow.values()].every((x) => x.reason.startsWith(`Row ${x.row},`))).toBe(true);
    expect(await listing('PF-000101')).toMatchObject({ stock: 7, priceCents: 400 });
    expect(await listing('PF-000102')).toMatchObject({ stock: 12, priceCents: 799 }); // untouched
    expect(await listing('PF-000104')).toMatchObject({ stock: 0, priceCents: 350 });
    expect(await listing('PF-000111')).toMatchObject({ stock: 7, priceCents: 999 });
    expect(r.import.rowsAccepted + r.import.rowsRejected).toBe(r.import.totalRows);
  });

  it('rejects a discontinued product row', async () => {
    c.drugReference.setVersion(2);
    await c.refresh.run();
    const r = await upload(csvOf([['PF-000110', '1', '1.00'], ['PF-000101', '2', '2.00']]));
    expect(r.import.rejections[0]).toMatchObject({ row: 1, code: 'discontinued_product' });
    expect(r.import.rowsAccepted).toBe(1);
  });

  it.each([
    ['not a .csv name', 'stock.txt', 'text/plain', csvOf([['PF-000101', '1', '1.00']]), 'file_type'],
    ['an executable type', 'stock.csv', 'application/x-msdownload', csvOf([['PF-000101', '1', '1.00']]), 'file_type'],
    ['empty', 'stock.csv', 'text/csv', '', 'file_empty'],
    ['header only', 'stock.csv', 'text/csv', 'catalog_id,stock,price\n', 'file_empty'],
    ['wrong header', 'stock.csv', 'text/csv', 'a,b,c\n1,2,3\n', 'header_invalid'],
    ['missing column', 'stock.csv', 'text/csv', 'catalog_id,price\nPF-000101,1.00\n', 'header_invalid'],
  ])('scenario 3: a non-conforming file (%s) is rejected entirely and nothing is saved', async (_n, name, type, text, code) => {
    const before = (await c.listings.list(await scopeOfStaff(c, 'verifiedStaff'))).listings;
    const t0 = await lastUpdate();
    c.clock.advanceMinutes(5);
    const r = await upload(text, { name, type });
    expect(r.kind).toBe('rejected');
    expect(r.import).toMatchObject({ outcome: 'rejected_entirely', countsAsUpdate: false });
    expect(r.import.rejections[0]).toMatchObject({ row: 0, code });
    expect(r.import.message).toBeTruthy();
    expect((await c.listings.list(await scopeOfStaff(c, 'verifiedStaff'))).listings).toEqual(before);
    expect(await lastUpdate()).toBe(t0);
  });

  it('rejects a file over 4 MB and a file over the row limit entirely', async () => {
    const small = await createTestContainer({ config: { maxCsvBytes: 60, maxCsvRows: 2 } });
    const scope = await scopeOfStaff(small, 'verifiedStaff');
    const tooBig = await small.feedImport.importContent(scope, { source: 'csv', content: csvOf([['PF-000101', '1', '1.00'], ['PF-000102', '1', '1.00'], ['PF-000103', '1', '1.00']]), fileName: 'a.csv' });
    expect(tooBig.import.rejections[0]?.code).toBe('file_too_large');
    const tooMany = await small.feedImport.importContent(scope, { source: 'csv', content: csvOf([['PF-000101', '1', '1'], ['PF-000102', '1', '1'], ['PF-000103', '1', '1']]).replace('1.00', '1'), fileName: 'a.csv' });
    expect(['too_many_rows', 'file_too_large']).toContain(tooMany.import.rejections[0]?.code);
    const rows = await createTestContainer({ config: { maxCsvRows: 2 } });
    const sc = await scopeOfStaff(rows, 'verifiedStaff');
    const r = await rows.feedImport.importContent(sc, { source: 'csv', content: csvOf([['PF-000101', '1', '1'], ['PF-000102', '1', '1'], ['PF-000103', '1', '1']]), fileName: 'a.csv' });
    expect(r.import.rejections[0]).toMatchObject({ code: 'too_many_rows' });
    expect(r.import.rejections[0]?.reason).toContain('2 rows');
  });

  it('scenario 4: a file with only invalid rows saves nothing and does not count', async () => {
    const t0 = await lastUpdate();
    c.clock.advanceMinutes(5);
    const r = await upload(csvOf([['PF-000101', 'x', '1.00'], ['PF-999999', '1', '1.00']]));
    expect(r.import).toMatchObject({ outcome: 'rejected_entirely', rowsAccepted: 0, rowsRejected: 2, countsAsUpdate: false });
    expect(await listing('PF-000101')).toMatchObject({ stock: 40, priceCents: 499 });
    expect(await lastUpdate()).toBe(t0);
  });

  it('scenario 5: a file naming a different pharmacy is rejected entirely and changes nothing for either pharmacy', async () => {
    const other = await scopeOfStaff(c, 'verifiedStaff2');
    const mine = await scopeOfStaff(c, 'verifiedStaff');
    const t0 = await lastUpdate();
    const r = await upload(csvOf([['PF-000101', '1', '1.00']].map((x) => [...x, other.pharmacyId]), 'catalog_id,stock,price,pharmacy_id'));
    expect(r.kind).toBe('rejected');
    expect(r.import.rejections[0]).toMatchObject({ code: 'pharmacy_mismatch', row: 0 });
    expect(await listing('PF-000101')).toMatchObject({ stock: 40 });
    expect(await listing('PF-000101', 'verifiedStaff2')).toMatchObject({ stock: 15, priceCents: 529 });
    expect(await lastUpdate()).toBe(t0);
    // a matching pharmacy_id is accepted
    const ok = await upload(csvOf([['PF-000101', '2', '2.00', mine.pharmacyId]], 'catalog_id,stock,price,pharmacy_id'));
    expect(ok.kind).toBe('finished');
  });

  it('scenario 6: products not in the file are unchanged', async () => {
    const before = await c.listings.list(await scopeOfStaff(c, 'verifiedStaff'));
    await upload(csvOf([['PF-000101', '1', '1.00']]));
    const after = await c.listings.list(await scopeOfStaff(c, 'verifiedStaff'));
    expect(after.listings.length).toBe(before.listings.length);
    for (const l of before.listings.filter((x) => x.catalogId !== 'PF-000101')) {
      expect(after.listings.find((x) => x.catalogId === l.catalogId)).toMatchObject({ stock: l.stock, price: l.price });
    }
  });

  it('scenario 7: only the latest finished CSV import is kept, and no file copy exists', async () => {
    const storedBefore = c.storage.count();
    const first = await upload(csvOf([['PF-000101', '1', '1.00']]));
    const second = await upload(csvOf([['PF-000101', '2', '2.00']]));
    const scope = await scopeOfStaff(c, 'verifiedStaff');
    const latest = await c.db.dataAccess.latestImports(scope);
    expect(latest.csv.finished?.id).toBe(second.import.id);
    expect(await c.db.dataAccess.getImport(scope, first.import.id)).toBeNull();
    expect(c.storage.count()).toBe(storedBefore); // no CSV is ever stored (only the seeded license documents exist)
  });

  it('scenario 8: a file whose values all match still counts as an update', async () => {
    const t0 = await lastUpdate();
    c.clock.advanceMinutes(120);
    const r = await upload(csvOf([['PF-000101', '40', '4.99'], ['PF-000102', '12', '7.99']]));
    expect(r.import).toMatchObject({ outcome: 'accepted_fully', rowsAccepted: 2, countsAsUpdate: true });
    expect(await lastUpdate()).toBe(c.clock.now().getTime());
    expect(await lastUpdate()).toBeGreaterThan(t0!);
    expect(await listing('PF-000101')).toMatchObject({ stock: 40, priceCents: 499 });
  });

  it('scenarios 9 and 10: any file within the limits shows its summary at once, up to 10,000 rows', async () => {
    const rows: string[][] = [];
    for (let i = 0; i < 10_000; i++) rows.push([i < 40 ? `PF-000${101 + (i % 20)}` : 'PF-999999', '1', '1.00']);
    const started = Date.now();
    const r = await upload(csvOf(rows));
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(r.import.totalRows).toBe(10_000);
    expect(r.import.status).toBe('finished');
    expect(r.import.rowsAccepted + r.import.rowsRejected).toBe(10_000);
  });

  it('scenario 11: a system problem before the commit changes nothing, records a failed import and keeps the last summary', async () => {
    const good = await upload(csvOf([['PF-000101', '6', '6.00']]));
    const scope = await scopeOfStaff(c, 'verifiedStaff');
    const t0 = await lastUpdate();
    c.clock.advanceMinutes(5);
    const spy = vi.spyOn(c.db.dataAccess, 'commitImport').mockRejectedValueOnce(new Error('boom'));
    const r = await upload(csvOf([['PF-000101', '99', '9.99']]));
    spy.mockRestore();
    expect(r.kind).toBe('failed');
    expect(r.import).toMatchObject({ status: 'failed', outcome: null, countsAsUpdate: false });
    expect(r.import.message).toMatch(/Nothing was changed/);
    expect(await listing('PF-000101')).toMatchObject({ stock: 6, priceCents: 600 });
    expect(await lastUpdate()).toBe(t0);
    const latest = await c.db.dataAccess.latestImports(scope);
    expect(latest.csv.finished?.id).toBe(good.import.id);
    expect(latest.csv.failed?.id).toBe(r.import.id);
    // the file can be uploaded again, and a finished import clears the failed record
    const again = await upload(csvOf([['PF-000101', '99', '9.99']]));
    expect(again.kind).toBe('finished');
    expect((await c.db.dataAccess.latestImports(scope)).csv.failed).toBeNull();
  });

  it('scenario 12: two uploads at nearly the same time are each applied whole and the later one stands', async () => {
    const [a, b] = await Promise.all([
      upload(csvOf([['PF-000101', '1', '1.11'], ['PF-000102', '1', '1.11']])),
      upload(csvOf([['PF-000101', '2', '2.22'], ['PF-000103', '2', '2.22']])),
    ]);
    expect([a.kind, b.kind]).toEqual(['finished', 'finished']);
    expect(await listing('PF-000102')).toMatchObject({ stock: 1, priceCents: 111 });
    expect(await listing('PF-000103')).toMatchObject({ stock: 2, priceCents: 222 });
    expect(await listing('PF-000101')).toMatchObject({ stock: 2, priceCents: 222 });
  });

  it('works for pending pharmacies too and never trims values (stray spaces are rejected)', async () => {
    const r = await upload(csvOf([['PF-000104', ' 5', '1.00'], ['PF-000119', '6', '8.99']]), { staff: 'pendingStaff' });
    expect(r.import.rowsAccepted).toBe(1);
    expect(r.import.rejections[0]).toMatchObject({ row: 1, code: 'bad_stock' });
  });

  it('accepts \\r\\n line ends', async () => {
    const r = await upload('catalog_id,stock,price\r\nPF-000101,3,3.00\r\n');
    expect(r.import.outcome).toBe('accepted_fully');
  });

  it('a manual save cancels nothing here, but an accepted import cancels a pending stale alert (the update counts)', async () => {
    const scope = await scopeOfStaff(c, 'verifiedStaff');
    await c.db.staleAlerts.createIfAbsent({ id: 'sal_x', pharmacyId: scope.pharmacyId, periodKey: 'k', status: 'pending', attempts: 0, notificationId: null, createdAt: c.clock.now(), sentAt: null });
    await upload(csvOf([['PF-000101', '3', '3.00']]));
    expect((await c.db.staleAlerts.get('sal_x'))?.status).toBe('cancelled');
    await c.db.staleAlerts.createIfAbsent({ id: 'sal_y', pharmacyId: scope.pharmacyId, periodKey: 'k2', status: 'pending', attempts: 0, notificationId: null, createdAt: c.clock.now(), sentAt: null });
    await upload('nonsense');
    expect((await c.db.staleAlerts.get('sal_y'))?.status).toBe('pending'); // a rejected file does not count
  });
});
