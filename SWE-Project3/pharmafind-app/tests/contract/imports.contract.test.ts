import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as importPost } from '@/app/api/pharmacy/imports/route';
import { GET as importGet } from '@/app/api/pharmacy/imports/[importId]/route';
import { GET as templateGet } from '@/app/api/pharmacy/imports/template/route';
import { body, formRequest, getRequest, params } from '../helpers/request-builder';
import { csvFile, csvOf, uploadForm } from '../helpers/fixtures';
import { admin, staffNew, staffPending, staffRejected, staffVerified, staffVerified2 } from '../helpers/session';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

type Detail = {
  id: string;
  source: string;
  status: string;
  outcome: string | null;
  totalRows: number;
  rowsAccepted: number;
  rowsRejected: number;
  countsAsUpdate: boolean;
  message: string | null;
  rejections: Array<{ row: number; field: string; code: string; reason: string }>;
  page: number;
  pageCount: number;
};
type Err = { error: { code: string; message: string; fields?: Record<string, string> } };

const post = (cookie: string | null, file: File | null, over: { origin?: string | null } = {}) =>
  importPost(formRequest('POST', '/api/pharmacy/imports', uploadForm(file), { cookie, origin: over.origin }));
const good = () => csvFile(csvOf([['PF-000101', '5', '4.50'], ['PF-000102', '1', 'x']]));

describe('POST /api/pharmacy/imports (US2)', () => {
  it('201 with the summary and the rejected rows', async () => {
    const res = await post(await staffVerified(), good());
    expect(res.status).toBe(201);
    const d = await body<Detail>(res);
    expect(d).toMatchObject({ source: 'csv', status: 'finished', outcome: 'accepted_with_rejections', rowsAccepted: 1, rowsRejected: 1, countsAsUpdate: true, page: 1, pageCount: 1 });
    expect(d.rejections[0]).toMatchObject({ row: 2, field: 'price', code: 'bad_price' });
  });

  it('a whole-file rejection is 201 with outcome rejected_entirely and nothing saved', async () => {
    const res = await post(await staffVerified(), csvFile('a,b\n1,2\n'));
    expect(res.status).toBe(201);
    const d = await body<Detail>(res);
    expect(d).toMatchObject({ outcome: 'rejected_entirely', countsAsUpdate: false });
    expect(d.rejections[0]).toMatchObject({ row: 0, code: 'header_invalid' });
    const wrongType = await body<Detail>(await post(await staffVerified(), csvFile(csvOf([['PF-000101', '1', '1.00']]), 'x.exe', 'application/x-msdownload')));
    expect(wrongType.rejections[0]?.code).toBe('file_type');
  });

  it('400-class validation when the file is missing or more than one', async () => {
    const none = await post(await staffVerified(), null);
    expect(none.status).toBe(422);
    expect((await body<Err>(none)).error.fields?.file).toBeTruthy();
    const form = uploadForm(good());
    form.append('file', good());
    expect((await importPost(formRequest('POST', '/api/pharmacy/imports', form, { cookie: await staffVerified() }))).status).toBe(422);
  });

  it('500 import_failed with nothing changed when a system problem stops the import', async () => {
    const spy = vi.spyOn(c.db.dataAccess, 'commitImport').mockRejectedValueOnce(new Error('boom'));
    const res = await post(await staffVerified(), csvFile(csvOf([['PF-000101', '99', '9.99']])));
    spy.mockRestore();
    expect(res.status).toBe(500);
    const e = await body<Err>(res);
    expect(e.error.code).toBe('import_failed');
    expect(e.error.message).toMatch(/Nothing was changed/);
  });

  it('401 anonymous, 403 admin, 409 no_pharmacy', async () => {
    expect((await post(null, good())).status).toBe(401);
    expect((await post(await admin(), good())).status).toBe(403);
    const none = await post(await staffNew(), good());
    expect(none.status).toBe(409);
    expect((await body<Err>(none)).error.code).toBe('no_pharmacy');
  });

  it('pending, verified and rejected pharmacies can upload (FR-029)', async () => {
    for (const cookie of [await staffPending(), await staffVerified(), await staffRejected()]) {
      expect((await post(cookie, csvFile(csvOf([['PF-000104', '1', '1.00']])))).status).toBe(201);
    }
  });

  it('a file naming another pharmacy is rejected entirely (FR-011)', async () => {
    const other = (await (await (await import('@/app/api/pharmacy/route')).GET(getRequest('/api/pharmacy', { cookie: await staffVerified2() }))).json()) as { pharmacy: { id: string } };
    const text = csvOf([['PF-000101', '1', '1.00', other.pharmacy.id]], 'catalog_id,stock,price,pharmacy_id');
    const d = await body<Detail>(await post(await staffVerified(), csvFile(text)));
    expect(d.rejections[0]?.code).toBe('pharmacy_mismatch');
  });

  it('applies the same-origin check', async () => {
    expect((await post(await staffVerified(), good(), { origin: 'http://evil.example' })).status).toBe(403);
  });
});

describe('GET /api/pharmacy/imports/{importId} and the template', () => {
  it('returns the own import, pages rejected rows by 50, and 404s another pharmacy', async () => {
    const rows: string[][] = [];
    for (let i = 0; i < 120; i++) rows.push(['PF-999999', '1', '1.00']);
    rows.push(['PF-000101', '1', '1.00']);
    const created = await body<Detail>(await post(await staffVerified(), csvFile(csvOf(rows))));
    expect(created.rejections).toHaveLength(50);
    expect(created.pageCount).toBe(3);
    const cookie = await staffVerified();
    const p3 = await body<Detail>(await importGet(getRequest(`/api/pharmacy/imports/${created.id}?page=3`, { cookie }), params({ importId: created.id })));
    expect(p3.rejections).toHaveLength(20);
    expect(p3.page).toBe(3);
    const foreign = await importGet(getRequest(`/api/pharmacy/imports/${created.id}`, { cookie: await staffVerified2() }), params({ importId: created.id }));
    expect(foreign.status).toBe(404);
    const missing = await importGet(getRequest('/api/pharmacy/imports/imp_nope', { cookie }), params({ importId: 'imp_nope' }));
    expect(missing.status).toBe(404);
    expect(await body(foreign)).toEqual(await body(missing));
    expect((await importGet(getRequest(`/api/pharmacy/imports/${created.id}?page=abc`, { cookie }), params({ importId: created.id }))).status).toBe(422);
    expect((await importGet(getRequest(`/api/pharmacy/imports/${created.id}`), params({ importId: created.id }))).status).toBe(401);
    expect((await importGet(getRequest(`/api/pharmacy/imports/${created.id}`, { cookie: await admin() }), params({ importId: created.id }))).status).toBe(403);
  });

  it('serves the header-only template to staff only', async () => {
    const res = await templateGet(getRequest('/api/pharmacy/imports/template', { cookie: await staffVerified() }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/csv/);
    expect(res.headers.get('content-disposition')).toMatch(/attachment/);
    expect(await res.text()).toBe('catalog_id,stock,price,pharmacy_id\n');
    expect((await templateGet(getRequest('/api/pharmacy/imports/template'))).status).toBe(401);
    expect((await templateGet(getRequest('/api/pharmacy/imports/template', { cookie: await admin() }))).status).toBe(403);
  });
});
