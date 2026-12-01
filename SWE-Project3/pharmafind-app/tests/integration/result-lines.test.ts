import { beforeEach, describe, expect, it } from 'vitest';
import { searchBody } from '../helpers/public';
import { scopeOfStaff, seededPharmacyByStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

const search = (term: string) => c.search.search(searchBody({ term }) as never);
const group = async (term: string, name: string) => (await search(term)).pharmacies.find((p) => p.name === name)!;

describe('result lines show exactly what is stored (US2, SC-006, FR-012, FR-015, FR-016, FR-019)', () => {
  it('one line per presentation, each with its own dosage form, strength, pack size and price (never a yes/no)', async () => {
    const main = await group('painease', 'Main Street Pharmacy');
    expect(main.lines.map((l) => [l.catalogId, l.dosageForm, l.strength, l.packSize, l.price])).toEqual([
      ['PF-000101', 'tablet', '200 mg', '24 tablets', '4.99'],
      ['PF-000102', 'tablet', '400 mg', '24 tablets', '7.99'],
    ]);
    expect(main.lines.every((l) => l.stockStatus === 'In stock')).toBe(true);
  });

  it('every line and pharmacy carries brand and generic name, name, address, distance, last-updated and the verified badge', async () => {
    const main = await group('painease', 'Main Street Pharmacy');
    expect(main).toMatchObject({ name: 'Main Street Pharmacy', verifiedBadge: 'Verified pharmacy' });
    expect(main.address).toMatchObject({ line1: '100 Main St', city: 'Lakeside' });
    expect(main.distanceText).toMatch(/miles?$/);
    expect(main.lines[0]).toMatchObject({ brandName: 'Painease', genericName: 'ibuprofen', medicine: 'ibuprofen' });
    const stored = await c.db.dataAccess.latestCountingSync(await scopeOfStaff(c, 'verifiedStaff'));
    expect(main.lastUpdated).toBe(stored!.at.toISOString());
  });

  it('prices are exact: 12.50 stays 12.50, 0.10 stays 0.10, 19.99 stays 19.99', async () => {
    const scope = await scopeOfStaff(c, 'verifiedStaff');
    await c.listings.save(scope, 'PF-000101', { stock: '5', price: '12.50' });
    await c.listings.save(scope, 'PF-000102', { stock: '5', price: '0.10' });
    await c.listings.save(scope, 'PF-000103', { stock: '5', price: '19.99' });
    const main = await group('painease', 'Main Street Pharmacy');
    expect(Object.fromEntries(main.lines.map((l) => [l.catalogId, l.price]))).toEqual({ 'PF-000101': '12.50', 'PF-000102': '0.10', 'PF-000103': '19.99' });
  });

  it('the prescription label is "Prescription only" or "Available without a prescription"', async () => {
    const rx = await group('cardiostat', 'Main Street Pharmacy');
    expect(rx.lines.every((l) => l.prescriptionOnly && l.prescriptionLabel === 'Prescription only')).toBe(true);
    const otc = await group('painease', 'Main Street Pharmacy');
    expect(otc.lines.every((l) => !l.prescriptionOnly && l.prescriptionLabel === 'Available without a prescription')).toBe(true);
  });

  it('there is no per-listing time and no exact stock count in a line', async () => {
    const main = await group('painease', 'Main Street Pharmacy');
    for (const l of main.lines) expect(Object.keys(l)).not.toEqual(expect.arrayContaining(['updatedAt']));
    expect(JSON.stringify(main)).not.toMatch(/"stock":|updatedAt/);
  });
});

describe('the stale label (SC-007, FR-018)', () => {
  it('is not stale at exactly 24 hours, is stale just over, and applies to the whole pharmacy', async () => {
    expect((await group('painease', 'Oak Avenue Drugs')).stale).toBe(true); // seeded 30 hours old
    expect((await group('painease', 'Oak Avenue Drugs')).freshnessText).toMatch(/^Likely out of date: last updated /);
    const fresh = await group('painease', 'Main Street Pharmacy');
    expect(fresh.stale).toBe(false);
    expect(fresh.freshnessText).toMatch(/^Last updated /);
    c.clock.advanceMinutes(22 * 60); // Main was updated 2 hours before the start: 24 hours exactly
    expect((await group('painease', 'Main Street Pharmacy')).stale).toBe(false);
    c.clock.advanceMinutes(1);
    const over = await group('painease', 'Main Street Pharmacy');
    expect(over.stale).toBe(true);
    expect(over.freshnessText).toContain(over.lastUpdated!.slice(0, 10));
    // every line of a stale pharmacy is covered by the one pharmacy-level label
    expect(over.lines.length).toBeGreaterThan(1);
  });

  it('an update that counts makes the whole pharmacy fresh again', async () => {
    const scope = await scopeOfStaff(c, 'verifiedStaff2');
    expect((await group('painease', 'Oak Avenue Drugs')).stale).toBe(true);
    await c.listings.save(scope, 'PF-000117', { stock: '9', price: '12.00' });
    const after = await group('painease', 'Oak Avenue Drugs');
    expect(after.stale).toBe(false);
    expect(after.freshnessText).toMatch(/^Last updated /);
  });
});

describe('wheelchair access uses the reviewed value only (FR-017, FR-017a)', () => {
  it('yes, no, never reviewed and a pending change', async () => {
    const r = await search('painease');
    const by = Object.fromEntries(r.pharmacies.map((p) => [p.name, p.accessibility]));
    expect(by['Main Street Pharmacy']).toEqual({ state: 'yes', text: 'Wheelchair accessible' });
    expect(by['Oak Avenue Drugs']).toEqual({ state: 'no', text: 'Not wheelchair accessible' });
    expect(by['Birch Lane Pharmacy']).toEqual({ state: null, text: null }); // never reviewed: no flag
    expect(by['Ridge Road Health']).toEqual({ state: 'yes', text: 'Wheelchair accessible' }); // pending change to "no" is ignored
  });

  it('a claimed value is ignored until an administrator reviews it, and approval switches it on the next search', async () => {
    const birchScope = await scopeOfStaff(c, 'verifiedStaff3');
    const birch = await seededPharmacyByStaff(c, 'verifiedStaff3');
    await c.db.scoped.submitChange(birchScope, { expectedVersion: birch.version, patch: { accessibilityClaimed: 'yes' } });
    expect((await group('painease', 'Birch Lane Pharmacy')).accessibility.state).toBeNull();
    // approve verified4's pending change to "no"
    const ridge = await seededPharmacyByStaff(c, 'verifiedStaff4');
    const [req] = (await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(ridge.id)).filter((r) => r.kind === 'accessibility_change' && r.status === 'pending');
    const out = await c.db.unscoped.forActor('admin:t').decide({
      requestId: req!.id, expectedRequestVersion: req!.version,
      requestPatch: { status: 'approved', decidedAt: c.clock.now(), decidedBy: 'admin:t' },
      pharmacyPatch: { accessibilityReviewed: 'no', accessibilityPendingReview: null }, auditAction: 'approve_accessibility',
    });
    expect(out.kind).toBe('ok');
    expect((await group('painease', 'Ridge Road Health')).accessibility).toEqual({ state: 'no', text: 'Not wheelchair accessible' });
  });
});

describe('different medicines are told apart (FR-015a)', () => {
  it('a search matching two medicines names each line\'s own medicine and lists both', async () => {
    const r = await search('ca'); // Calmol (paracetamol) and Cardiostat (atorvastatin)
    expect(r.medicines).toEqual(expect.arrayContaining(['atorvastatin', 'paracetamol']));
    const lines = r.pharmacies.flatMap((p) => p.lines);
    for (const l of lines) expect(l.medicine).toBe(l.genericName);
    expect(new Set(lines.map((l) => l.medicine)).size).toBeGreaterThanOrEqual(2);
  });
});
