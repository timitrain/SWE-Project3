import { describe, expect, it } from 'vitest';
import { generatePharmacies, searchBody } from '../helpers/public';
import { createTestContainer } from '../helpers/test-container';

/** SC-001: results in under 5 seconds for a region with up to 300 registered pharmacies (generated here, never seeded). */
describe('search performance with 300 generated pharmacies (SC-001, FR-029)', () => {
  it('returns the first page and a later page each in under 5 seconds, nearest first, 20 pharmacies on the first page', async () => {
    const c = await createTestContainer();
    await generatePharmacies(c, 300, 30);
    const run = async (page: number) => {
      const started = Date.now();
      const r = await c.search.search(searchBody({ term: 'painease', page }) as never);
      return { r, ms: Date.now() - started };
    };
    const first = await run(1);
    const later = await run(8);
    expect(first.ms).toBeLessThan(5000);
    expect(later.ms).toBeLessThan(5000);
    expect(first.r.pharmacies).toHaveLength(20);
    expect(first.r.totalPharmacies).toBeGreaterThan(200);
    expect(first.r.pageSize).toBe(20);
    const miles = first.r.pharmacies.map((p) => p.distanceMiles!);
    expect([...miles].sort((a, b) => a - b)).toEqual(miles);
    expect(later.r.page).toBe(8);
    expect(later.r.pharmacies.length).toBeGreaterThan(0);
    // a common short word that matches many products still returns a first page quickly
    const short = Date.now();
    const many = await c.search.search(searchBody({ term: 'ca' }) as never);
    expect(Date.now() - short).toBeLessThan(5000);
    expect(many.pharmacies).toHaveLength(20);
  }, 60_000);
});
