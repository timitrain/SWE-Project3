import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addressOf, coordsOf, generatePharmacies, INSIDE, INSIDE_2, searchBody } from '../helpers/public';
import { scopeOfStaff, seededPharmacyByStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

const search = (over: Record<string, unknown> = {}) => c.search.search(searchBody(over) as never);
const names = (r: Awaited<ReturnType<typeof search>>) => r.pharmacies.map((p) => p.name);

describe('consumer search (US1, FR-001 to FR-014)', () => {
  it('finds a product by brand or generic name, in any letter case and by the start of the name', async () => {
    for (const term of ['cetirizine', 'CETIRIZINE', 'Cetiriz', 'allerclear', 'ALLERCLEAR', 'aller']) {
      const r = await search({ term });
      expect(r.outcome, term).toBe('results');
      expect(r.pharmacies.length, term).toBeGreaterThan(0);
      expect(r.pharmacies.every((p) => p.lines.length > 0)).toBe(true);
    }
    // the start of the name only, not the middle
    expect((await search({ term: 'clear' })).outcome).toBe('no_product_match');
  });

  it('a product matched by both its brand and generic name appears once', async () => {
    const r = await search({ term: 'ce' }); // "Cetirex" (brand) and cetirizine (generic) both start with "ce"
    for (const p of r.pharmacies) {
      const ids = p.lines.map((l) => l.catalogId);
      expect(new Set(ids).size).toBe(ids.length);
    }
    const birch = r.pharmacies.find((p) => p.name === 'Birch Lane Pharmacy')!;
    expect(birch.lines.filter((l) => l.catalogId === 'PF-000110')).toHaveLength(1);
  });

  it('lists only verified pharmacies, with stock above zero, for products that are not discontinued (SC-005)', async () => {
    // Calmol: Harbor (pending) lists PF-000104, Main has it at stock 0; Birch and Ridge have it and Oak has PF-000105 in stock
    const r = await search({ term: 'calmol' });
    expect(names(r).sort()).toEqual(['Birch Lane Pharmacy', 'Oak Avenue Drugs', 'Ridge Road Health']);
    expect(names(r)).not.toContain('Harbor Health Pharmacy'); // pending
    expect(names(r)).not.toContain('Main Street Pharmacy'); // stock 0
    // a discontinued product never appears, and its name no longer matches
    c.drugReference.setVersion(2);
    await c.refresh.run();
    expect((await search({ term: 'cetirex' })).outcome).toBe('no_product_match');
    const cet = await search({ term: 'cetirizine' });
    expect(cet.pharmacies.flatMap((p) => p.lines.map((l) => l.catalogId))).not.toContain('PF-000110');
  });

  it('orders nearest first with each distance in miles, equal distances alphabetical (SC-004)', async () => {
    const r = await search({ term: 'ibuprofen' });
    const miles = r.pharmacies.map((p) => p.distanceMiles!);
    expect(miles.length).toBeGreaterThanOrEqual(3);
    expect([...miles].sort((a, b) => a - b)).toEqual(miles);
    expect(r.pharmacies[0]?.distanceText).toMatch(/^\d+\.\d (miles|mile)$/);
    expect(r.distanceAvailable).toBe(true);
    // tie: put Oak at exactly Main's place; Main (alphabetically first) must come first
    const main = await seededPharmacyByStaff(c, 'verifiedStaff');
    const oak = await seededPharmacyByStaff(c, 'verifiedStaff2');
    await c.db.unscoped.forActor('system:t').updateLocation(oak.id, { location: main.location, locationStatus: 'confirmed', locationRetryAt: null });
    const tie = await search({ term: 'painease' });
    const order = names(tie);
    expect(order.indexOf('Main Street Pharmacy')).toBeLessThan(order.indexOf('Oak Avenue Drugs'));
    const a = tie.pharmacies.find((p) => p.name === 'Main Street Pharmacy')!;
    const b = tie.pharmacies.find((p) => p.name === 'Oak Avenue Drugs')!;
    expect(a.distanceMiles).toBe(b.distanceMiles);
  });

  it('two pharmacies with the same name are told apart by address', async () => {
    const oakScope = await scopeOfStaff(c, 'verifiedStaff2');
    const oak = await seededPharmacyByStaff(c, 'verifiedStaff2');
    await c.db.scoped.submitChange(oakScope, { expectedVersion: oak.version, patch: { name: 'Main Street Pharmacy' } });
    const r = await search({ term: 'painease' });
    const same = r.pharmacies.filter((p) => p.name === 'Main Street Pharmacy');
    expect(same).toHaveLength(2);
    expect(new Set(same.map((p) => p.address.line1)).size).toBe(2);
  });

  it('says "no medicine matches" and "no pharmacy has it in stock" differently (FR-005)', async () => {
    const none = await search({ term: 'zzzz' });
    expect(none).toMatchObject({ outcome: 'no_product_match', pharmacies: [], totalPharmacies: 0 });
    expect(none.message).toMatch(/No medicine matches/);
    expect(none.message).toMatch(/spelling/);
    // Ironwell (PF-000119) is listed only by the pending pharmacy: the product exists, nobody verified has it
    const stockless = await search({ term: 'ironwell' });
    expect(stockless).toMatchObject({ outcome: 'none_in_stock', pharmacies: [] });
    expect(stockless.message).toMatch(/in stock right now/);
    expect(stockless.message).not.toBe(none.message);
  });

  it('pages 20 pharmacies at a time and a later page continues the same order', async () => {
    await generatePharmacies(c, 45, 40);
    const p1 = await search({ term: 'painease' });
    expect(p1).toMatchObject({ page: 1, pageSize: 20, totalPharmacies: 49, pageCount: 3 });
    expect(p1.pharmacies).toHaveLength(20);
    const p2 = await search({ term: 'painease', page: 2 });
    const p3 = await search({ term: 'painease', page: 3 });
    expect(p2.pharmacies).toHaveLength(20);
    expect(p3.pharmacies).toHaveLength(9);
    const all = [...p1.pharmacies, ...p2.pharmacies, ...p3.pharmacies];
    expect(new Set(all.map((p) => p.pharmacyId)).size).toBe(49);
    const miles = all.map((p) => p.distanceMiles!);
    expect([...miles].sort((a, b) => a - b)).toEqual(miles);
    // a page beyond the end is clamped, never blank
    const beyond = await search({ term: 'painease', page: 99 });
    expect(beyond.page).toBe(3);
    expect(beyond.pharmacies).toHaveLength(9);
  });

  it('uses the Geocoding service only for a typed address, and never for coordinates', async () => {
    const spy = vi.spyOn(c.geocoder, 'geocode');
    await search({ origin: coordsOf(INSIDE) });
    expect(spy).not.toHaveBeenCalled();
    const typed = await search({ origin: addressOf(INSIDE_2) });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(typed.origin).toEqual({ lat: INSIDE_2.point.lat, lng: INSIDE_2.point.lng });
    expect(typed.pharmacies.length).toBeGreaterThan(0);
  });

  it('refuses a missing origin and an address that cannot be found, with no results', async () => {
    await expect(c.search.search({ term: 'cetirizine' })).rejects.toMatchObject({ code: 'origin_required' });
    await expect(search({ origin: addressOf({ address: { line1: '1 Nowhere Pl', city: 'Lakeside', state: 'TX', postalCode: '75099' } }) })).rejects.toMatchObject({ code: 'address_not_found' });
  });

  it('an invalid term is refused before anything is searched', async () => {
    const spy = vi.spyOn(c.geocoder, 'geocode');
    for (const term of ['', 'a', '!!!', 'x'.repeat(61)]) await expect(search({ term, origin: addressOf(INSIDE) })).rejects.toMatchObject({ code: 'validation', fields: { term: expect.any(String) } });
    expect(spy).not.toHaveBeenCalled();
  });

  it('is stateless: the same request gives the same answer and nothing is kept between requests', async () => {
    const a = await search({ term: 'cetirizine' });
    const b = await search({ term: 'cetirizine' });
    expect(b).toEqual(a);
    expect(Object.keys(c.search)).toEqual(['d']);
  });
});
