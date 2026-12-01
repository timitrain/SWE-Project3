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

describe('pharmacy details (US4, FR-025)', () => {
  it('shows contact details, badge, accessibility, freshness and every matching in-stock presentation', async () => {
    const d = await c.details.details(ids.verifiedStaff!, { term: 'painease', origin: coordsOf(INSIDE) });
    expect(d.pharmacy).toMatchObject({
      name: 'Main Street Pharmacy', phone: '(214) 555-0101', contactEmail: 'hello@mainstreet.example', verifiedBadge: 'Verified pharmacy',
      accessibility: { state: 'yes', text: 'Wheelchair accessible' }, stale: false,
    });
    expect(d.pharmacy.address).toMatchObject({ line1: '100 Main St' });
    expect(d.pharmacy.freshnessText).toMatch(/^Last updated /);
    expect(d.pharmacy.distanceText).toMatch(/miles?$/);
    expect(d.lines.map((l) => [l.catalogId, l.dosageForm, l.strength, l.packSize, l.price, l.stockStatus])).toEqual([
      ['PF-000101', 'tablet', '200 mg', '24 tablets', '4.99', 'In stock'],
      ['PF-000102', 'tablet', '400 mg', '24 tablets', '7.99', 'In stock'],
    ]);
  });

  it('a stale pharmacy is labelled in its freshness text; accessibility is the reviewed value only', async () => {
    const oak = await c.details.details(ids.verifiedStaff2!, { term: 'painease' });
    expect(oak.pharmacy.stale).toBe(true);
    expect(oak.pharmacy.freshnessText).toMatch(/^Likely out of date/);
    expect(oak.pharmacy.accessibility.state).toBe('no');
    const birch = await c.details.details(ids.verifiedStaff3!, { term: 'painease' });
    expect(birch.pharmacy.accessibility).toEqual({ state: null, text: null });
  });

  it('shows only the presentations that match the term and are in stock', async () => {
    const d = await c.details.details(ids.verifiedStaff!, { term: 'calmol' });
    expect(d.lines).toEqual([]); // Main has Calmol PF-000104 at stock 0
    const e = await c.details.details(ids.verifiedStaff3!, { term: 'calmol' });
    expect(e.lines.map((l) => l.catalogId)).toEqual(['PF-000104']);
  });

  it('a pharmacy that is pending, rejected, revoked or does not exist is the identical unavailable error', async () => {
    const harbor = await seededPharmacyByStaff(c, 'pendingStaff');
    const river = await seededPharmacyByStaff(c, 'rejectedStaff');
    const errors = [] as unknown[];
    for (const id of [harbor.id, river.id, 'ph_missing']) {
      try {
        await c.details.details(id, { term: 'painease' });
        throw new Error('should have thrown');
      } catch (e) {
        errors.push({ code: (e as { code: string }).code, message: (e as Error).message });
      }
    }
    expect(errors[0]).toEqual({ code: 'pharmacy_unavailable', message: 'That pharmacy is no longer available.' });
    expect(errors[1]).toEqual(errors[0]);
    expect(errors[2]).toEqual(errors[0]);
  });

  it('a pharmacy that loses verified status after the results were shown becomes unavailable on the next request', async () => {
    expect((await c.details.details(ids.verifiedStaff!, { term: 'painease' })).lines.length).toBeGreaterThan(0);
    const main = await seededPharmacyByStaff(c, 'verifiedStaff');
    await c.db.scoped.submitChange(await scopeOfStaff(c, 'verifiedStaff'), { expectedVersion: main.version, patch: { verificationStatus: 'pending' } });
    await expect(c.details.details(ids.verifiedStaff!, { term: 'painease' })).rejects.toMatchObject({ code: 'pharmacy_unavailable' });
  });

  it('refuses an invalid term, and has no distance without coordinates or with an unusable typed address', async () => {
    await expect(c.details.details(ids.verifiedStaff!, { term: '!!!' })).rejects.toMatchObject({ code: 'validation' });
    expect((await c.details.details(ids.verifiedStaff!, { term: 'painease' })).pharmacy.distanceText).toBeNull();
    const typed = await c.details.details(ids.verifiedStaff!, { term: 'painease', origin: { kind: 'address', address: { line1: '1 Nowhere Pl', city: 'Lakeside', state: 'TX', postalCode: '75099' } } });
    expect(typed.pharmacy.distanceText).toBeNull();
  });

  it('exposes no private field', async () => {
    const d = await c.details.details(ids.verifiedStaff!, { term: 'painease' });
    expect(Object.keys(d.pharmacy).sort()).toEqual(['accessibility', 'address', 'contactEmail', 'distanceMiles', 'distanceText', 'freshnessText', 'lastUpdated', 'name', 'pharmacyId', 'phone', 'stale', 'verifiedBadge']);
    expect(JSON.stringify(d)).not.toMatch(/PH-TX|license|owner|credential|claimed|version/i);
  });
});
