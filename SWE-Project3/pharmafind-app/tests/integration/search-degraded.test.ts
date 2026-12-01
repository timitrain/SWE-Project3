import { beforeEach, describe, expect, it } from 'vitest';
import { addressOf, coordsOf, FAR, INSIDE } from '../helpers/public';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

const typed = (term = 'painease') => c.search.search({ term, origin: addressOf(INSIDE) } as never);

describe('search when outside services have problems (US6, FR-009, SC-010)', () => {
  it.each(['unavailable', 'slow'] as const)('typed address with geocoding %s: alphabetical, no distances, a notice, never blank', async (mode) => {
    c.faults.set('geocoding', mode);
    const r = await typed();
    expect(r).toMatchObject({ outcome: 'results', origin: null, distanceAvailable: false });
    expect(r.pharmacies.map((p) => p.name)).toEqual(['Birch Lane Pharmacy', 'Main Street Pharmacy', 'Oak Avenue Drugs', 'Ridge Road Health']);
    for (const p of r.pharmacies) expect(p).toMatchObject({ distanceMiles: null, distanceText: null });
    expect(r.notices.join(' ')).toMatch(/alphabetical order and distances are not shown/);
  });

  it('coordinates with geocoding down still rank nearest first with no degradation notice', async () => {
    c.faults.set('geocoding', 'unavailable');
    const r = await c.search.search({ term: 'painease', origin: coordsOf(INSIDE) } as never);
    expect(r.distanceAvailable).toBe(true);
    expect(r.notices).toEqual([]);
    const miles = r.pharmacies.map((p) => p.distanceMiles!);
    expect(miles).toEqual([...miles].sort((a, b) => a - b));
  });

  it('an address the service cannot find is address_not_found, never ranked from a wrong place', async () => {
    await expect(c.search.search({ term: 'painease', origin: { kind: 'address', address: { line1: '1 Nowhere Pl', city: 'Lakeside', state: 'TX', postalCode: '75099' } } } as never)).rejects.toMatchObject({ code: 'address_not_found' });
  });

  it('directions being down does not change search results', async () => {
    const before = await typed();
    c.faults.set('directions', 'unavailable');
    expect(await typed()).toEqual(before);
  });

  it('an origin far outside the covered region still lists results nearest first, with a covered-area notice', async () => {
    const r = await c.search.search({ term: 'painease', origin: coordsOf(FAR) } as never);
    expect(r.outcome).toBe('results');
    expect(r.distanceAvailable).toBe(true);
    expect(r.notices.join(' ')).toMatch(/outside the area these pharmacies cover/);
    const near = await c.search.search({ term: 'painease', origin: coordsOf(INSIDE) } as never);
    expect(near.notices.join(' ')).not.toMatch(/outside the area/);
  });
});
