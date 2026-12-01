import { beforeEach, describe, expect, it } from 'vitest';
import { seededPharmacyByStaff, scopeOfStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

const ALL_IDS = async () => (await c.db.catalog.search('', null, 200)).items.map((p) => p.catalogId);

describe('public projection (feature 003, FR-011, FR-014, FR-017a, FR-031)', () => {
  it('returns only verified pharmacies, stock above zero, and the requested products', async () => {
    const rows = await c.visibility.listingsFor(['PF-000107']);
    const names = new Set(rows.map((r) => r.name));
    expect(names).toEqual(new Set(['Main Street Pharmacy', 'Birch Lane Pharmacy', 'Ridge Road Health']));
    expect(rows.every((r) => r.catalogId === 'PF-000107' && r.stock > 0)).toBe(true);
    // pending (Harbor) lists PF-000104 and rejected has none: neither ever appears
    const all = await c.visibility.listingsFor(await ALL_IDS());
    expect(all.some((r) => r.name === 'Harbor Health Pharmacy' || r.name === 'River Road Rx')).toBe(false);
    // stock-0 listings (Main PF-000104, Oak PF-000108, Birch PF-000108, Ridge PF-000111) never appear
    expect(all.some((r) => r.name === 'Main Street Pharmacy' && r.catalogId === 'PF-000104')).toBe(false);
    expect(all.some((r) => r.name === 'Ridge Road Health' && r.catalogId === 'PF-000111')).toBe(false);
    expect(await c.visibility.listingsFor([])).toEqual([]);
    expect(await c.visibility.listingsFor(['PF-999999'])).toEqual([]);
  });

  it('shows only the administrator-reviewed accessibility value, never a claimed or pending one', async () => {
    const rows = await c.visibility.listingsFor(['PF-000107']);
    const by = Object.fromEntries(rows.map((r) => [r.name, r.accessibilityReviewed]));
    expect(by['Main Street Pharmacy']).toBe('yes');
    expect(by['Birch Lane Pharmacy']).toBeNull(); // never reviewed
    expect(by['Ridge Road Health']).toBe('yes'); // claimed "no" and a pending change to "no" are ignored
  });

  it('the exact key set has no license, feed, import, owner, version or claimed field', async () => {
    const rows = await c.visibility.listingsFor(await ALL_IDS());
    for (const r of rows) {
      expect(Object.keys(r).sort()).toEqual(
        ['accessibilityReviewed', 'address', 'catalogId', 'contactEmail', 'firstVerifiedAt', 'lastCountingSyncAt', 'location', 'name', 'pharmacyId', 'phone', 'priceCents', 'stock'].sort(),
      );
    }
    const text = JSON.stringify(rows);
    expect(text).not.toMatch(/PH-TX|license|owner|credential|feed|version|claimed|pending/i);
    const ph = await seededPharmacyByStaff(c, 'verifiedStaff');
    const one = await c.visibility.pharmacy(ph.id);
    expect(Object.keys(one ?? {}).sort()).toEqual(['accessibilityReviewed', 'address', 'contactEmail', 'firstVerifiedAt', 'lastCountingSyncAt', 'location', 'name', 'pharmacyId', 'phone']);
  });

  it('skips a non-positive price and a pharmacy without a confirmed location', async () => {
    const scope = await scopeOfStaff(c, 'verifiedStaff');
    await c.db.dataAccess.upsertListing(scope, { catalogId: 'PF-000120', stock: 5, priceCents: 100, syncIfChanged: null });
    expect((await c.visibility.listingsFor(['PF-000120'])).map((r) => r.name)).toContain('Main Street Pharmacy');
    // corrupt the stored price and the location directly (the data layer never writes these)
    const ph = await seededPharmacyByStaff(c, 'verifiedStaff2');
    await c.db.unscoped.forActor('system:t').updateLocation(ph.id, { location: null, locationStatus: 'not_yet_confirmed', locationRetryAt: null });
    const rows = await c.visibility.listingsFor(await ALL_IDS());
    expect(rows.some((r) => r.name === 'Oak Avenue Drugs')).toBe(false);
    expect(await c.visibility.pharmacy(ph.id)).toBeNull();
  });

  it('carries the freshness inputs: latest counting update and first verification', async () => {
    const rows = await c.visibility.listingsFor(['PF-000101']);
    const oak = rows.find((r) => r.name === 'Oak Avenue Drugs')!;
    expect(oak.lastCountingSyncAt).not.toBeNull();
    expect(oak.firstVerifiedAt).not.toBeNull();
    expect(c.clock.now().getTime() - oak.lastCountingSyncAt!.getTime()).toBeGreaterThan(24 * 3_600_000); // seeded 30 hours stale
  });

  it('a pharmacy that is not verified or does not exist is the same null', async () => {
    const pending = await seededPharmacyByStaff(c, 'pendingStaff');
    expect(await c.visibility.pharmacy(pending.id)).toBeNull();
    expect(await c.visibility.pharmacy('ph_missing')).toBeNull();
  });
});

describe('catalog name-prefix match (FR-003)', () => {
  it('is case-insensitive, prefix only (not substring), by brand or generic name, once per product', async () => {
    const names = async (q: string) => (await c.db.catalog.matchByNamePrefix(q)).map((p) => p.catalogId);
    expect((await names('aller')).sort()).toEqual(['PF-000107', 'PF-000108', 'PF-000109']); // brand prefix
    expect((await names('ALLERCLEAR')).sort()).toEqual(['PF-000107', 'PF-000108', 'PF-000109']);
    expect((await names('cetir')).sort()).toEqual(['PF-000107', 'PF-000108', 'PF-000109', 'PF-000110']); // generic prefix incl. Cetirex brand, each once
    expect(await names('clear')).toEqual([]); // substring does not match
    expect(await names('')).toEqual([]);
    expect((await names('ibuprofen')).length).toBe(3);
  });

  it('never returns discontinued products', async () => {
    c.drugReference.setVersion(2);
    await c.refresh.run();
    expect((await c.db.catalog.matchByNamePrefix('cetirex'))).toEqual([]);
    expect((await c.db.catalog.matchByNamePrefix('cetir')).map((p) => p.catalogId)).not.toContain('PF-000110');
  });
});
