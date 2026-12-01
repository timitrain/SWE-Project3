import { beforeEach, describe, expect, it, vi } from 'vitest';
import { coordsOf, FAR, INSIDE } from '../helpers/public';
import { seededPharmacyByStaff, verifiedPharmacyIds } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
let ids: Record<string, string>;
beforeEach(async () => {
  c = await createTestContainer();
  ids = await verifiedPharmacyIds(c);
});

const dir = (staff: string, mode?: 'driving' | 'walking' | 'transit', origin: never = coordsOf(INSIDE) as never) => c.directionsService.directions({ pharmacyId: ids[staff]!, origin, mode });

describe('directions (US5, FR-027 to FR-029)', () => {
  it('driving is the default and walking and transit are honoured', async () => {
    const d = await dir('verifiedStaff');
    expect(d).toMatchObject({ outcome: 'route', mode: 'driving', message: null });
    expect(d.url).toContain('travelmode=driving');
    expect((await dir('verifiedStaff', 'walking')).url).toContain('travelmode=walking');
    expect((await dir('verifiedStaff', 'transit')).url).toContain('travelmode=transit');
  });

  it('the destination is the verified pharmacy looked up by ID, and the link is a plain URL with no key or script', async () => {
    const main = await dir('verifiedStaff');
    const oak = await dir('verifiedStaff2');
    expect(main.url).not.toBe(oak.url);
    expect(main.address).toMatchObject({ line1: '100 Main St' });
    expect(main.url).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?/);
    expect(main.url).not.toMatch(/key=|javascript:|<script/i);
  });

  it('transit beyond the limit is mode_unavailable with a message and the address; another mode then works', async () => {
    const r = await c.directionsService.directions({ pharmacyId: ids.verifiedStaff!, origin: coordsOf(FAR) as never, mode: 'transit' });
    expect(r).toMatchObject({ outcome: 'mode_unavailable', url: null, mode: 'transit' });
    expect(r.message).toContain('100 Main St');
    expect((await c.directionsService.directions({ pharmacyId: ids.verifiedStaff!, origin: coordsOf(FAR) as never, mode: 'driving' })).outcome).toBe('route');
  });

  it.each(['unavailable', 'slow'] as const)('a %s directions service gives service_unavailable with a message and the address, and search still works', async (mode) => {
    c.faults.set('directions', mode);
    const r = await dir('verifiedStaff');
    expect(r).toMatchObject({ outcome: 'service_unavailable', url: null });
    expect(r.message).toMatch(/Directions are unavailable right now/);
    expect(r.message).toContain('100 Main St');
    const s = await c.search.search({ term: 'painease', origin: coordsOf(INSIDE) } as never);
    expect(s.outcome).toBe('results');
  });

  it('an unverified or missing pharmacy is pharmacy_unavailable', async () => {
    const harbor = await seededPharmacyByStaff(c, 'pendingStaff');
    for (const id of [harbor.id, 'ph_missing']) {
      await expect(c.directionsService.directions({ pharmacyId: id, origin: coordsOf(INSIDE) as never })).rejects.toMatchObject({ code: 'pharmacy_unavailable' });
    }
  });

  it('the adapter is called only by a directions request, and a typed address is sent as text when there are no coordinates', async () => {
    const spy = vi.spyOn(c.directions, 'getRoute');
    await c.search.search({ term: 'painease', origin: coordsOf(INSIDE) } as never);
    await c.compare.compare({ items: [{ pharmacyId: ids.verifiedStaff!, catalogId: 'PF-000101' }], purpose: 'select' });
    await c.details.details(ids.verifiedStaff!, { term: 'painease' });
    expect(spy).not.toHaveBeenCalled();
    await dir('verifiedStaff');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0].origin).toEqual({ kind: 'coords', lat: INSIDE.point.lat, lng: INSIDE.point.lng });
    await c.directionsService.directions({ pharmacyId: ids.verifiedStaff!, origin: { kind: 'address', address: { line1: '12 Willow Ct', city: 'Lakeside', state: 'TX', postalCode: '75001' } } });
    expect(spy.mock.calls[1]![0].origin).toEqual({ kind: 'text', text: '12 Willow Ct, Lakeside, TX 75001' });
  });
});
