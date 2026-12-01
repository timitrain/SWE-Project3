import { beforeEach, describe, expect, it } from 'vitest';
import { POST as directionsPost } from '@/app/api/public/directions/route';
import { coordsOf, FAR, INSIDE, publicPost } from '../helpers/public';
import { body } from '../helpers/request-builder';
import { seededPharmacyByStaff, verifiedPharmacyIds } from '../helpers/scenarios';
import { staffVerified } from '../helpers/session';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
let ids: Record<string, string>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
  ids = await verifiedPharmacyIds(c);
});

type Err = { error: { code: string; message: string; fields?: Record<string, string> } };
type Res = { outcome: string; mode: string; url: string | null; address: Record<string, string>; message: string | null };
const post = (b: unknown, ip = '10.5.0.1', opts: { cookie?: string | null; origin?: string } = {}) => publicPost(directionsPost as never, '/api/public/directions', b, { ip, ...opts });

describe('POST /api/public/directions (US5)', () => {
  it.each([
    ['a missing pharmacyId', { origin: coordsOf(INSIDE) }, 'pharmacyId'],
    ['a missing origin', { pharmacyId: 'x' }, 'origin'],
    ['bad coordinates', { pharmacyId: 'x', origin: { kind: 'coords', lat: 200, lng: 0 } }, 'origin'],
    ['a mode outside the three', { pharmacyId: 'x', origin: coordsOf(INSIDE), mode: 'flying' }, 'mode'],
    ['an unknown field', { pharmacyId: 'x', origin: coordsOf(INSIDE), destination: 'elsewhere' }, '_'],
  ])('refuses %s with 422 naming the field', async (_n, payload, field) => {
    const res = await post(payload);
    expect(res.status).toBe(422);
    const e = await body<Err>(res);
    expect(Object.keys(e.error.fields ?? {}).some((k) => k === field || k.startsWith(field)), JSON.stringify(e)).toBe(true);
  });

  it('a route, a service failure and an unavailable mode are all 200 with the documented fields and the address', async () => {
    const ok = await post({ pharmacyId: ids.verifiedStaff, origin: coordsOf(INSIDE) });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('cache-control')).toBe('no-store');
    const a = await body<Res>(ok);
    expect(a).toMatchObject({ outcome: 'route', mode: 'driving', message: null });
    expect(a.url).toMatch(/^https:\/\//);
    expect(a.address.line1).toBe('100 Main St');
    const far = await body<Res>(await post({ pharmacyId: ids.verifiedStaff, origin: coordsOf(FAR), mode: 'transit' }, '10.5.0.2'));
    expect(far).toMatchObject({ outcome: 'mode_unavailable', url: null });
    expect(far.address.line1).toBe('100 Main St');
    c.faults.set('directions', 'unavailable');
    const down = await post({ pharmacyId: ids.verifiedStaff, origin: coordsOf(INSIDE) }, '10.5.0.3');
    expect(down.status).toBe(200);
    expect(await body<Res>(down)).toMatchObject({ outcome: 'service_unavailable', url: null, address: { line1: '100 Main St' } });
  });

  it('the not-available body is identical for an unverified and a missing pharmacy; no cookie is needed or used', async () => {
    const harbor = await seededPharmacyByStaff(c, 'pendingStaff');
    const a = await post({ pharmacyId: harbor.id, origin: coordsOf(INSIDE) }, '10.5.1.1');
    const b = await post({ pharmacyId: 'ph_missing', origin: coordsOf(INSIDE) }, '10.5.1.2');
    expect([a.status, b.status]).toEqual([404, 404]);
    expect((await body<Err>(a)).error).toEqual((await body<Err>(b)).error);
    const withCookie = await post({ pharmacyId: ids.verifiedStaff, origin: coordsOf(INSIDE) }, '10.5.1.3', { cookie: await staffVerified() });
    expect(withCookie.headers.get('set-cookie')).toBeNull();
  });

  it('is rate limited in its own group (30 per minute) with Retry-After, and checks the origin header', async () => {
    const payload = { pharmacyId: ids.verifiedStaff, origin: coordsOf(INSIDE) };
    for (let i = 0; i < 30; i++) expect((await post(payload, '10.5.9.9')).status).toBe(200);
    const res = await post(payload, '10.5.9.9');
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await post(payload, '10.5.9.8', { origin: 'http://evil.example' })).status).toBe(403);
  });
});
