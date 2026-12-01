import { beforeEach, describe, expect, it } from 'vitest';
import { GET as listGet } from '@/app/api/pharmacy/listings/route';
import { PUT as listPut } from '@/app/api/pharmacy/listings/[catalogId]/route';
import { body, getRequest, jsonRequest, params } from '../helpers/request-builder';
import { admin, staffNew, staffPending, staffRejected, staffVerified, staffVerified2 } from '../helpers/session';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

type Err = { error: { code: string; message: string; fields?: Record<string, string> } };
type Saved = { listing: { catalogId: string; stock: number; price: string }; changed: boolean; lastSuccessfulUpdate: string | null };

const put = (cookie: string | null, catalogId: string, payload: unknown) =>
  listPut(jsonRequest('PUT', `/api/pharmacy/listings/${catalogId}`, payload, { cookie }), params({ catalogId }));

describe('PUT /api/pharmacy/listings/{catalogId} validation (US1, FR-002)', () => {
  it.each([
    ['0.10', 10], ['19.99', 1999], ['99999.99', 9999999], ['5', 500],
  ])('accepts price %s', async (price) => {
    const res = await put(await staffVerified(), 'PF-000103', { stock: '3', price });
    expect(res.status).toBe(200);
    expect((await body<Saved>(res)).listing.price).toBe(Number(price).toFixed(2).replace(/^(\d+)\.(\d\d)$/, '$1.$2'));
  });

  it.each(['0', '0.00', '-1', '3.999', '1e3', '1,000.00', '$5', ' 5', '5.', '.5', '05', '100000', '', 'free'])('rejects price %j naming the price field', async (price) => {
    const res = await put(await staffVerified(), 'PF-000103', { stock: '1', price });
    expect(res.status).toBe(422);
    expect((await body<Err>(res)).error.fields?.price).toBeTruthy();
  });

  it.each(['-1', '1.5', '1e2', 'abc', ' 1', '01', '1000001', ''])('rejects stock %j naming the stock field', async (stock) => {
    const res = await put(await staffVerified(), 'PF-000103', { stock, price: '1.00' });
    expect(res.status).toBe(422);
    expect((await body<Err>(res)).error.fields?.stock).toBeTruthy();
  });

  it('accepts the stock boundaries 0 and 1,000,000', async () => {
    const cookie = await staffVerified();
    expect((await put(cookie, 'PF-000103', { stock: '0', price: '1.00' })).status).toBe(200);
    expect((await put(cookie, 'PF-000103', { stock: '1000000', price: '1.00' })).status).toBe(200);
  });

  it('rejects a missing field, an extra pharmacyId, a JSON number for price or stock, and a bad catalog ID', async () => {
    const cookie = await staffVerified();
    expect((await put(cookie, 'PF-000103', { stock: '1' })).status).toBe(422);
    expect((await put(cookie, 'PF-000103', { price: '1.00' })).status).toBe(422);
    expect((await put(cookie, 'PF-000103', { stock: '1', price: '1.00', pharmacyId: 'ph_other' })).status).toBe(422);
    const num = await put(cookie, 'PF-000103', { stock: '1', price: 12.5 });
    expect(num.status).toBe(422);
    expect((await body<Err>(num)).error.fields?.price).toMatch(/text/);
    expect((await put(cookie, 'PF-000103', { stock: 5, price: '1.00' })).status).toBe(422);
    expect((await put(cookie, 'not-an-id', { stock: '1', price: '1.00' })).status).toBe(422);
  });

  it('404 for an unknown product, 422 for a discontinued one', async () => {
    const cookie = await staffVerified();
    expect((await put(cookie, 'PF-999999', { stock: '1', price: '1.00' })).status).toBe(404);
    c.drugReference.setVersion(2);
    await c.refresh.run();
    const res = await put(cookie, 'PF-000110', { stock: '1', price: '1.00' });
    expect(res.status).toBe(422);
    expect((await body<Err>(res)).error.code).toBe('product_discontinued');
  });

  it('a no-change save returns changed:false', async () => {
    const cookie = await staffVerified();
    await put(cookie, 'PF-000103', { stock: '4', price: '4.00' });
    expect((await body<Saved>(await put(cookie, 'PF-000103', { stock: '4', price: '4.00' }))).changed).toBe(false);
  });
});

describe('access rules on the listing routes (FR-026, FR-027, FR-029)', () => {
  it('401 anonymous, 403 admin, 409 no_pharmacy for staff with no pharmacy', async () => {
    expect((await listGet(getRequest('/api/pharmacy/listings'))).status).toBe(401);
    expect((await put(null, 'PF-000103', { stock: '1', price: '1.00' })).status).toBe(401);
    expect((await listGet(getRequest('/api/pharmacy/listings', { cookie: await admin() }))).status).toBe(403);
    expect((await put(await admin(), 'PF-000103', { stock: '1', price: '1.00' })).status).toBe(403);
    const none = await listGet(getRequest('/api/pharmacy/listings', { cookie: await staffNew() }));
    expect(none.status).toBe(409);
    expect((await body<Err>(none)).error.code).toBe('no_pharmacy');
    expect((await put(await staffNew(), 'PF-000103', { stock: '1', price: '1.00' })).status).toBe(409);
  });

  it('staff of pending, verified and rejected pharmacies each manage their own listings', async () => {
    for (const cookie of [await staffPending(), await staffVerified(), await staffRejected()]) {
      expect((await put(cookie, 'PF-000103', { stock: '2', price: '2.00' })).status).toBe(200);
      expect((await listGet(getRequest('/api/pharmacy/listings', { cookie }))).status).toBe(200);
    }
  });

  it('requires the same-origin check on PUT', async () => {
    const res = await listPut(jsonRequest('PUT', '/api/pharmacy/listings/PF-000103', { stock: '1', price: '1.00' }, { cookie: await staffVerified(), origin: 'http://evil.example' }), params({ catalogId: 'PF-000103' }));
    expect(res.status).toBe(403);
  });
});

describe('GET /api/pharmacy/listings', () => {
  it('returns the caller own listings with catalog presentation and the feed flag', async () => {
    const res = await listGet(getRequest('/api/pharmacy/listings', { cookie: await staffVerified2() }));
    const data = await body<{ listings: Array<{ catalogId: string; price: string; product: { brandName: string; prescriptionLabel: string } }>; feedEnabled: boolean }>(res);
    expect(data.feedEnabled).toBe(true);
    expect(data.listings).toHaveLength(10);
    expect(data.listings.every((l) => /^\d+\.\d\d$/.test(l.price) && l.product.brandName.length > 0)).toBe(true);
    expect(data.listings.every((l) => ['Prescription only', 'Available without a prescription'].includes(l.product.prescriptionLabel))).toBe(true);
  });
});
