import { beforeEach, describe, expect, it } from 'vitest';
import { POST as comparePost } from '@/app/api/public/compare/route';
import { POST as detailsPost } from '@/app/api/public/pharmacies/[pharmacyId]/route';
import { coordsOf, INSIDE, publicPost } from '../helpers/public';
import { body } from '../helpers/request-builder';
import { seededPharmacyByStaff, verifiedPharmacyIds } from '../helpers/scenarios';
import { admin, staffVerified } from '../helpers/session';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
let ids: Record<string, string>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
  ids = await verifiedPharmacyIds(c);
});

type Err = { error: { code: string; message: string; fields?: Record<string, string> } };
const cmp = (b: unknown, ip = '10.4.0.1', opts: { cookie?: string | null } = {}) => publicPost(comparePost as never, '/api/public/compare', b, { ip, ...opts });
const det = (id: string, b: unknown, ip = '10.4.1.1', opts: { cookie?: string | null } = {}) => publicPost(detailsPost as never, `/api/public/pharmacies/${id}`, b, { ip, routeParams: { pharmacyId: id }, ...opts });
const it2 = (staff: string, catalogId: string) => ({ pharmacyId: ids[staff]!, catalogId });

describe('POST /api/public/compare (US4)', () => {
  it.each([
    ['no items field', { purpose: 'view' }, 'items'],
    ['empty items', { items: [], purpose: 'view' }, 'items'],
    ['more than eight items', { items: Array.from({ length: 9 }, (_, i) => ({ pharmacyId: `p${i}`, catalogId: 'PF-000101' })), purpose: 'view' }, 'items'],
    ['a malformed catalog ID', { items: [{ pharmacyId: 'p', catalogId: 'nope' }], purpose: 'view' }, 'items.0.catalogId'],
    ['a missing pharmacy ID', { items: [{ catalogId: 'PF-000101' }], purpose: 'view' }, 'items.0.pharmacyId'],
    ['a bad purpose', { items: [{ pharmacyId: 'p', catalogId: 'PF-000101' }], purpose: 'both' }, 'purpose'],
    ['an origin that is a typed address', { items: [{ pharmacyId: 'p', catalogId: 'PF-000101' }], purpose: 'view', origin: { kind: 'address', address: {} } }, 'origin'],
    ['an unknown field', { items: [{ pharmacyId: 'p', catalogId: 'PF-000101' }], purpose: 'view', pharmacyName: 'x' }, '_'],
  ])('refuses %s, naming the problem', async (_n, payload, field) => {
    const res = await cmp(payload);
    expect(res.status).toBe(422);
    const e = await body<Err>(res);
    expect(e.error.code).toBe('validation');
    expect(Object.keys(e.error.fields ?? {}).some((k) => k === field || k.startsWith(field)), JSON.stringify(e)).toBe(true);
  });

  it('works with no cookie, never reads one, is never cached and shows only public fields', async () => {
    const payload = { items: [it2('verifiedStaff', 'PF-000101'), it2('verifiedStaff2', 'PF-000101')], purpose: 'view', origin: coordsOf(INSIDE) };
    const plain = await cmp(payload);
    expect(plain.status).toBe(200);
    expect(plain.headers.get('cache-control')).toBe('no-store');
    expect(plain.headers.get('set-cookie')).toBeNull();
    const a = await body<{ medicine: string; items: Array<Record<string, unknown>> }>(plain);
    expect(a.medicine).toBe('ibuprofen');
    expect(Object.keys(a.items[0]!).sort()).toEqual(['accessibility', 'address', 'contactEmail', 'distanceMiles', 'distanceText', 'freshnessText', 'lastUpdated', 'line', 'name', 'pharmacyId', 'phone', 'stale', 'verifiedBadge']);
    expect(JSON.stringify(a)).not.toMatch(/PH-TX|license|owner|credential|claimed|version/i);
    const withStaff = await body(await cmp(payload, '10.4.0.2', { cookie: await staffVerified() }));
    const withAdmin = await body(await cmp(payload, '10.4.0.3', { cookie: await admin() }));
    expect(withStaff).toEqual(a);
    expect(withAdmin).toEqual(a);
  });

  it('refusals carry the codes of the rules and leave the visitor to keep their earlier selection', async () => {
    const mk = async (items: unknown[], purpose: string) => (await body<Err>(await cmp({ items, purpose }, `10.4.2.${items.length}${purpose.length}`))).error.code;
    expect(await mk([it2('verifiedStaff', 'PF-000101')], 'view')).toBe('compare_too_few');
    expect(await mk([it2('verifiedStaff', 'PF-000101'), it2('verifiedStaff3', 'PF-000104')], 'select')).toBe('compare_different_medicine');
    expect(await mk([it2('verifiedStaff', 'PF-000101'), it2('verifiedStaff', 'PF-000101')], 'select')).toBe('compare_duplicate');
    expect(await mk([it2('verifiedStaff', 'PF-000101'), { pharmacyId: 'ph_missing', catalogId: 'PF-000101' }], 'select')).toBe('compare_item_unavailable');
    const five = [it2('verifiedStaff', 'PF-000101'), it2('verifiedStaff', 'PF-000102'), it2('verifiedStaff2', 'PF-000101'), it2('verifiedStaff3', 'PF-000101'), it2('verifiedStaff4', 'PF-000102')];
    const res = await cmp({ items: five, purpose: 'select' }, '10.4.3.9');
    expect(res.status).toBe(422);
    expect((await body<Err>(res)).error.code).toBe('compare_too_many');
  });

  it('is rate limited in the "other" group and checks the origin header', async () => {
    const payload = { items: [it2('verifiedStaff', 'PF-000101')], purpose: 'select' };
    for (let i = 0; i < 120; i++) expect((await cmp(payload, '10.4.9.9')).status).toBe(200);
    const res = await cmp(payload, '10.4.9.9');
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    const bad = await publicPost(comparePost as never, '/api/public/compare', payload, { ip: '10.4.9.8', origin: 'http://evil.example' });
    expect(bad.status).toBe(403);
  });
});

describe('POST /api/public/pharmacies/{pharmacyId} (US4)', () => {
  it('returns the pharmacy and its matching presentations, uncached, with no cookie needed', async () => {
    const res = await det(ids.verifiedStaff!, { term: 'painease', origin: coordsOf(INSIDE) });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const d = await body<{ pharmacy: { name: string; distanceText: string }; lines: unknown[] }>(res);
    expect(d.pharmacy.name).toBe('Main Street Pharmacy');
    expect(d.pharmacy.distanceText).toMatch(/miles?$/);
    expect(d.lines).toHaveLength(2);
    expect(JSON.stringify(d)).not.toMatch(/PH-TX|license|owner|credential|claimed|version/i);
  });

  it.each([['an empty term', { term: '' }], ['a one-character term', { term: 'a' }], ['a symbols-only term', { term: '!!!' }], ['no term', {}], ['an unknown field', { term: 'painease', x: 1 }]])('refuses %s with 422', async (_n, payload) => {
    expect((await det(ids.verifiedStaff!, payload)).status).toBe(422);
  });

  it('the not-available body is identical for an unverified pharmacy and a missing one', async () => {
    const harbor = await seededPharmacyByStaff(c, 'pendingStaff');
    const a = await det(harbor.id, { term: 'painease' }, '10.4.5.1');
    const b = await det('ph_does_not_exist', { term: 'painease' }, '10.4.5.2');
    expect(a.status).toBe(404);
    expect(b.status).toBe(404);
    const ea = await body<Err>(a);
    const eb = await body<Err>(b);
    expect(ea.error).toEqual(eb.error);
    expect(ea.error.code).toBe('pharmacy_unavailable');
  });

  it('is rate limited and checks the origin header', async () => {
    for (let i = 0; i < 120; i++) await det(ids.verifiedStaff!, { term: 'painease' }, '10.4.6.6');
    expect((await det(ids.verifiedStaff!, { term: 'painease' }, '10.4.6.6')).status).toBe(429);
    const bad = await publicPost(detailsPost as never, '/api/public/pharmacies/x', { term: 'painease' }, { ip: '10.4.6.7', routeParams: { pharmacyId: 'x' }, origin: 'http://evil.example' });
    expect(bad.status).toBe(403);
  });
});
