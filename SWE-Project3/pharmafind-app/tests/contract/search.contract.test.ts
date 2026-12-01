import { beforeEach, describe, expect, it } from 'vitest';
import { POST } from '@/app/api/public/search/route';
import { addressOf, coordsOf, INSIDE, publicPost, searchBody } from '../helpers/public';
import { body, jsonRequest } from '../helpers/request-builder';
import { admin, staffVerified } from '../helpers/session';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

type Err = { error: { code: string; message: string; fields?: Record<string, string> } };
type Line = Record<string, unknown>;
type Group = Record<string, unknown> & { lines: Line[] };
type Res = Record<string, unknown> & { outcome: string; pharmacies: Group[]; filter: Record<string, unknown> };

const post = (b: unknown, ip = '10.1.0.1', opts: { cookie?: string | null; origin?: string | null } = {}) => publicPost(POST, '/api/public/search', b, { ip, ...opts });
const badRaw = (text: string) =>
  POST(new Request('http://localhost:3000/api/public/search', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' }, body: text }));

describe('POST /api/public/search input validation (FR-002, FR-006)', () => {
  it.each([
    ['empty', ''], ['spaces', '   '], ['one character', 'a'], ['61 characters', 'x'.repeat(61)], ['symbols only', '!!!'], ['dashes only', '---'],
    ['control characters', 'ab\u0000cd'], ['markup', '<script>alert(1)</script>'],
  ])('refuses a term that is %s, naming the term field', async (_n, term) => {
    const res = await post(searchBody({ term }));
    expect(res.status).toBe(422);
    const e = await body<Err>(res);
    expect(e.error.code).toBe('validation');
    expect(e.error.fields?.term).toBeTruthy();
  });

  it.each([
    ['latitude too high', { kind: 'coords', lat: 91, lng: -96 }, 'origin.lat'],
    ['latitude too low', { kind: 'coords', lat: -91, lng: -96 }, 'origin.lat'],
    ['longitude too high', { kind: 'coords', lat: 32, lng: 181 }, 'origin.lng'],
    ['longitude too low', { kind: 'coords', lat: 32, lng: -181 }, 'origin.lng'],
    ['only latitude given', { kind: 'coords', lat: 32 }, 'origin.lng'],
    ['latitude as text', { kind: 'coords', lat: '32', lng: -96 }, 'origin.lat'],
    ['address missing the city', { kind: 'address', address: { line1: '1 A St', state: 'TX', postalCode: '75001' } }, 'origin.address.city'],
    ['street too long', { kind: 'address', address: { line1: 'x'.repeat(121), city: 'Lakeside', state: 'TX', postalCode: '75001' } }, 'origin.address.line1'],
    ['state spelled out', { kind: 'address', address: { line1: '1 A St', city: 'Lakeside', state: 'Texas', postalCode: '75001' } }, 'origin.address.state'],
    ['ZIP too short', { kind: 'address', address: { line1: '1 A St', city: 'Lakeside', state: 'TX', postalCode: '1234' } }, 'origin.address.postalCode'],
    ['address with an extra field', { kind: 'address', address: { line1: '1 A St', city: 'Lakeside', state: 'TX', postalCode: '75001', country: 'US' } }, 'origin.address'],
  ])('refuses an origin with %s', async (_n, origin, field) => {
    const res = await post(searchBody({ origin }));
    expect(res.status).toBe(422);
    const e = await body<Err>(res);
    expect(Object.keys(e.error.fields ?? {}).some((k) => k.startsWith(field)), JSON.stringify(e)).toBe(true);
  });

  it.each([0, -1, 1.5, 1001, '2', null])('refuses page %j', async (page) => {
    const res = await post(searchBody({ page }));
    expect(res.status).toBe(422);
    expect(Object.keys((await body<Err>(res)).error.fields ?? {})).toContain('page');
  });

  it('refuses unknown fields, a non-boolean filter, a non-JSON body and an empty body', async () => {
    expect((await post(searchBody({ pharmacyId: 'ph_1' }))).status).toBe(422);
    expect((await post(searchBody({ accessibleOnly: 'yes' }))).status).toBe(422);
    expect((await badRaw('not json')).status).toBe(422);
    expect((await badRaw('')).status).toBe(422);
    expect((await badRaw('[]')).status).toBe(422);
    expect((await post({})).status).toBe(422);
  });

  it('a search with neither coordinates nor an address is not run: origin_required', async () => {
    const res = await post({ term: 'cetirizine' });
    expect(res.status).toBe(422);
    const e = await body<Err>(res);
    expect(e.error.code).toBe('origin_required');
    expect(e.error.message).toMatch(/current location|type an address/);
  });

  it('an address the service cannot find is address_not_found with no results', async () => {
    const res = await post(searchBody({ origin: { kind: 'address', address: { line1: '1 Nowhere Pl', city: 'Lakeside', state: 'TX', postalCode: '75099' } } }));
    expect(res.status).toBe(422);
    const e = await body<Err & Record<string, unknown>>(res);
    expect(e.error.code).toBe('address_not_found');
    expect(e.error.message).toMatch(/type it again|current location/);
    expect('pharmacies' in e).toBe(false);
  });
});

describe('POST /api/public/search access and privacy (FR-001, FR-031)', () => {
  it('works with no cookie, and a staff or administrator cookie changes nothing; never sets a cookie; never cached', async () => {
    const plain = await post(searchBody());
    expect(plain.status).toBe(200);
    expect(plain.headers.get('set-cookie')).toBeNull();
    expect(plain.headers.get('cache-control')).toBe('no-store');
    const a = await body<Res>(plain);
    const withStaff = await body<Res>(await post(searchBody(), '10.1.0.2', { cookie: await staffVerified() }));
    const withAdmin = await body<Res>(await post(searchBody(), '10.1.0.3', { cookie: await admin() }));
    expect(withStaff).toEqual(a);
    expect(withAdmin).toEqual(a);
  });

  it('the exact key set of the response, each pharmacy and each line has no private field', async () => {
    const res = await body<Res>(await post(searchBody({ term: 'cetirizine' })));
    expect(Object.keys(res).sort()).toEqual(['distanceAvailable', 'filter', 'medicines', 'message', 'notices', 'origin', 'outcome', 'page', 'pageCount', 'pageSize', 'pharmacies', 'totalPharmacies']);
    expect(Object.keys(res.filter).sort()).toEqual(['accessibleOnly', 'hiddenUnknownAccessibility']);
    const g = res.pharmacies[0]!;
    expect(Object.keys(g).sort()).toEqual(['accessibility', 'address', 'contactEmail', 'distanceMiles', 'distanceText', 'freshnessText', 'lastUpdated', 'lines', 'name', 'pharmacyId', 'phone', 'stale', 'verifiedBadge']);
    expect(Object.keys(g.lines[0]!).sort()).toEqual(['brandName', 'catalogId', 'dosageForm', 'genericName', 'medicine', 'packSize', 'prescriptionLabel', 'prescriptionOnly', 'price', 'stockStatus', 'strength']);
    expect(JSON.stringify(res)).not.toMatch(/PH-TX|license|owner|credential|feed|version|claimed|pending|stock":\d/i);
  });

  it('same-origin requests only', async () => {
    expect((await post(searchBody(), '10.1.0.9', { origin: 'http://evil.example' })).status).toBe(403);
  });

  it('the thirty-first search in a minute is 429 with Retry-After; another caller is unaffected', async () => {
    for (let i = 0; i < 30; i++) expect((await post(searchBody(), '10.9.9.9')).status).toBe(200);
    const res = await post(searchBody(), '10.9.9.9');
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await body<Err>(res)).error.message).toMatch(/Too many attempts/);
    expect((await post(searchBody(), '10.9.9.8')).status).toBe(200);
    c.clock.advanceMinutes(2);
    expect((await post(searchBody(), '10.9.9.9')).status).toBe(200);
  });

  it('the typed address and coordinates give the same shape of response', async () => {
    const typed = await body<Res>(await post(searchBody({ origin: addressOf(INSIDE) })));
    const coords = await body<Res>(await post(searchBody({ origin: coordsOf(INSIDE) })));
    expect(Object.keys(typed).sort()).toEqual(Object.keys(coords).sort());
    expect(typed.origin).toEqual(coords.origin);
    void jsonRequest;
  });
});

describe('POST /api/public/search line and pharmacy invariants (US2)', () => {
  it('prices are two-decimal strings, stock is always "In stock", the badge is fixed, access state is yes, no or null, stale agrees with its text, and no stock count or claimed value is sent', async () => {
    const res = await body<Res>(await post(searchBody({ term: 'ce' }), '10.2.0.1'));
    expect(res.pharmacies.length).toBeGreaterThan(0);
    for (const g of res.pharmacies) {
      expect(g.verifiedBadge).toBe('Verified pharmacy');
      expect([null, 'yes', 'no']).toContain((g.accessibility as { state: string | null }).state);
      const text = g.freshnessText as string;
      expect(g.stale ? /^Likely out of date/.test(text) : /^Last updated/.test(text)).toBe(true);
      for (const l of g.lines) {
        expect(l.price).toMatch(/^\d+\.\d{2}$/);
        expect(l.stockStatus).toBe('In stock');
        expect(Object.keys(l)).not.toContain('stock');
      }
    }
    expect(JSON.stringify(res)).not.toMatch(/accessibilityClaimed|accessibilityPendingReview|claimed/i);
  });
});

describe('POST /api/public/search accessibleOnly (US3)', () => {
  it('accepts only a boolean, treats omitted as false, and echoes it in filter', async () => {
    for (const bad of ['true', 1, 0, null, 'yes']) {
      const res = await post(searchBody({ accessibleOnly: bad }), '10.3.0.1');
      expect(res.status, JSON.stringify(bad)).toBe(422);
      expect(Object.keys((await body<Err>(res)).error.fields ?? {})).toContain('accessibleOnly');
    }
    const omitted = await body<Res>(await post(searchBody({ term: 'painease' }), '10.3.0.2'));
    expect(omitted.filter).toEqual({ accessibleOnly: false, hiddenUnknownAccessibility: 0 });
    const on = await body<Res>(await post(searchBody({ term: 'painease', accessibleOnly: true }), '10.3.0.3'));
    expect(on.filter).toEqual({ accessibleOnly: true, hiddenUnknownAccessibility: 1 });
    expect(on.pharmacies.every((g) => (g.accessibility as { state: string }).state === 'yes')).toBe(true);
  });
});

describe('POST /api/public/search degraded and failure responses (US6)', () => {
  it('geocoding down: HTTP 200, origin null, distanceAvailable false and the notice; coordinates are unaffected', async () => {
    c.faults.set('geocoding', 'unavailable');
    const res = await post(searchBody({ term: 'painease', origin: { kind: 'address', address: { line1: '12 Willow Ct', city: 'Lakeside', state: 'TX', postalCode: '75001' } } }), '10.6.0.1');
    expect(res.status).toBe(200);
    const d = await body<Res & { origin: unknown; distanceAvailable: boolean; notices: string[] }>(res);
    expect(d.origin).toBeNull();
    expect(d.distanceAvailable).toBe(false);
    expect(d.notices.join(' ')).toMatch(/alphabetical/);
    const ok = await body<{ distanceAvailable: boolean }>(await post(searchBody({ term: 'painease' }), '10.6.0.2'));
    expect(ok.distanceAvailable).toBe(true);
  });

  it('address_not_found is 422, advises retyping or using the current location, and never echoes the address', async () => {
    const res = await post(searchBody({ term: 'painease', origin: { kind: 'address', address: { line1: '1 Nowhere Pl', city: 'Lakeside', state: 'TX', postalCode: '75099' } } }), '10.6.0.3');
    expect(res.status).toBe(422);
    const e = await body<Err>(res);
    expect(e.error.code).toBe('address_not_found');
    expect(e.error.message).toMatch(/current location/i);
    expect(JSON.stringify(e)).not.toMatch(/Nowhere|75099/);
  });
});
