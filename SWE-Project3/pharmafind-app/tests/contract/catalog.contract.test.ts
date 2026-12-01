import { beforeEach, describe, expect, it } from 'vitest';
import { GET as search } from '@/app/api/catalog/route';
import { GET as one } from '@/app/api/catalog/[catalogId]/route';
import * as catalogRoute from '@/app/api/catalog/route';
import * as catalogItemRoute from '@/app/api/catalog/[catalogId]/route';
import { body, getRequest, params } from '../helpers/request-builder';
import { admin, staffNew, staffVerified } from '../helpers/session';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

type Product = { catalogId: string; brandName: string; genericName: string; status: string; prescriptionOnly: boolean };
type Page = { items: Product[]; next: string | null };
type Err = { error: { code: string; message: string } };

describe('GET /api/catalog (US6, FR-033)', () => {
  it('401 for anonymous, 403 for administrators', async () => {
    expect((await search(getRequest('/api/catalog'))).status).toBe(401);
    expect((await search(getRequest('/api/catalog', { cookie: await admin() }))).status).toBe(403);
  });

  it('searches by brand, generic name and exact catalog ID for staff with or without a pharmacy', async () => {
    for (const cookie of [await staffVerified(), await staffNew()]) {
      const brand = await body<Page>(await search(getRequest('/api/catalog?q=allerclear', { cookie })));
      expect(brand.items.length).toBeGreaterThan(0);
      expect(brand.items.every((p) => p.brandName.toLowerCase().includes('allerclear'))).toBe(true);
      const generic = await body<Page>(await search(getRequest('/api/catalog?q=Metformin', { cookie })));
      expect(generic.items.every((p) => p.genericName === 'metformin')).toBe(true);
      const byId = await body<Page>(await search(getRequest('/api/catalog?q=PF-000205', { cookie })));
      expect(byId.items.map((p) => p.catalogId)).toEqual(['PF-000205']);
    }
  });

  it('pages by 25 and exposes the full presentation and Rx label', async () => {
    const cookie = await staffVerified();
    const p1 = await body<Page>(await search(getRequest('/api/catalog', { cookie })));
    expect(p1.items).toHaveLength(25);
    expect(p1.next).toBe('25');
    const p2 = await body<Page>(await search(getRequest('/api/catalog?cursor=25', { cookie })));
    expect(p2.items).toHaveLength(15);
    expect(p2.next).toBeNull();
    const first = p1.items[0] as Product & Record<string, unknown>;
    for (const k of ['dosageForm', 'strength', 'packSize', 'prescriptionOnly', 'prescriptionLabel', 'generalInfo', 'status']) expect(k in first).toBe(true);
  });

  it('labels discontinued products', async () => {
    c.drugReference.setVersion(2);
    await c.refresh.run();
    const page = await body<Page>(await search(getRequest('/api/catalog?q=cetirex', { cookie: await staffVerified() })));
    expect(page.items[0]?.status).toBe('discontinued');
  });

  it.each([
    ['q too long', '/api/catalog?q=' + 'a'.repeat(121)],
    ['bad cursor', '/api/catalog?cursor=abc'],
  ])('rejects %s', async (_n, path) => {
    const res = await search(getRequest(path, { cookie: await staffVerified() }));
    expect(res.status).toBe(422);
    expect((await body<Err>(res)).error.code).toBe('validation');
  });
});

describe('GET /api/catalog/{catalogId}', () => {
  it('returns one product; 404 unknown; 422 for a malformed ID; 401 anonymous; 403 admin', async () => {
    const cookie = await staffVerified();
    const ok = await one(getRequest('/api/catalog/PF-000101', { cookie }), params({ catalogId: 'PF-000101' }));
    expect(ok.status).toBe(200);
    expect((await body<Product>(ok)).brandName).toBe('Painease');
    expect((await one(getRequest('/api/catalog/PF-999999', { cookie }), params({ catalogId: 'PF-999999' }))).status).toBe(404);
    expect((await one(getRequest('/api/catalog/zzz', { cookie }), params({ catalogId: 'zzz' }))).status).toBe(422);
    expect((await one(getRequest('/api/catalog/PF-000101'), params({ catalogId: 'PF-000101' }))).status).toBe(401);
    expect((await one(getRequest('/api/catalog/PF-000101', { cookie: await admin() }), params({ catalogId: 'PF-000101' }))).status).toBe(403);
  });
});

describe('the catalog is read-only to staff', () => {
  it('exports no write handlers', () => {
    const writes = (m: object) => Object.keys(m).filter((k) => /^(PUT|POST|PATCH|DELETE)$/.test(k));
    expect(writes(catalogRoute)).toEqual([]);
    expect(writes(catalogItemRoute)).toEqual([]);
  });
});
