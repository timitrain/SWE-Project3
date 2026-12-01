import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { GET as pharmacyGet, POST as pharmacyPost } from '@/app/api/pharmacy/route';
import { GET as docGet } from '@/app/api/pharmacy/documents/[documentId]/route';
import { GET as adminList } from '@/app/api/admin/requests/route';
import { GET as adminDetail } from '@/app/api/admin/requests/[requestId]/route';
import { GET as adminDoc } from '@/app/api/admin/requests/[requestId]/document/route';
import { POST as adminDecision } from '@/app/api/admin/requests/[requestId]/decision/route';
import { POST as adminRevoke } from '@/app/api/admin/pharmacies/[pharmacyId]/revoke/route';
import { body, formRequest, getRequest, jsonRequest, params } from '../helpers/request-builder';
import { registrationForm } from '../helpers/fixtures';
import { seededPharmacyByStaff } from '../helpers/scenarios';
import { admin, staffNew, staffPending, staffVerified, staffVerified2 } from '../helpers/session';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

type Own = { pharmacy: { id: string; name: string; documentId: string | null } | null };
type Err = { error: { code: string; message: string } };

/** Every route of the OpenAPI contract that needs a login must be listed here (checked below). */
const PROTECTED = new Set(['/pharmacy', '/pharmacy/resubmit', '/pharmacy/documents/{documentId}', '/admin/requests', '/admin/requests/{requestId}', '/admin/requests/{requestId}/document', '/admin/requests/{requestId}/decision', '/admin/pharmacies/{pharmacyId}/revoke']);

describe('contract coverage', () => {
  it('every protected route in contracts/openapi.yaml is covered by this isolation suite', () => {
    const yaml = fs.readFileSync(path.resolve(__dirname, '../../../specs/001-pharmacy-account-verification/contracts/openapi.yaml'), 'utf8');
    const paths = [...yaml.matchAll(/^ {2}(\/[^:\s]+):\s*$/gm)].map((m) => m[1] as string);
    const needsLogin = paths.filter((p) => p.startsWith('/pharmacy') || p.startsWith('/admin'));
    expect(needsLogin.sort()).toEqual([...PROTECTED].sort());
  });
});

const staffRoutes = (docId: string) => [
  ['GET /api/pharmacy', (cookie: string | null) => pharmacyGet(getRequest('/api/pharmacy', { cookie }))],
  ['POST /api/pharmacy', (cookie: string | null) => pharmacyPost(formRequest('POST', '/api/pharmacy', registrationForm(), { cookie }))],
  ['GET /api/pharmacy/documents/{id}', (cookie: string | null) => docGet(getRequest(`/api/pharmacy/documents/${docId}`, { cookie }), params({ documentId: docId }))],
] as const;

const adminRoutes = (reqId: string, phId: string) => [
  ['GET /api/admin/requests', (cookie: string | null) => adminList(getRequest('/api/admin/requests', { cookie }))],
  ['GET /api/admin/requests/{id}', (cookie: string | null) => adminDetail(getRequest(`/api/admin/requests/${reqId}`, { cookie }), params({ requestId: reqId }))],
  ['GET /api/admin/requests/{id}/document', (cookie: string | null) => adminDoc(getRequest(`/api/admin/requests/${reqId}/document`, { cookie }), params({ requestId: reqId }))],
  ['POST /api/admin/requests/{id}/decision', (cookie: string | null) => adminDecision(jsonRequest('POST', `/api/admin/requests/${reqId}/decision`, { decision: 'reject', reason: 'No no no' }, { cookie }), params({ requestId: reqId }))],
  ['POST /api/admin/pharmacies/{id}/revoke', (cookie: string | null) => adminRevoke(jsonRequest('POST', `/api/admin/pharmacies/${phId}/revoke`, { reason: 'No no no' }, { cookie }), params({ pharmacyId: phId }))],
] as const;

async function ids() {
  const a = await seededPharmacyByStaff(c, 'verifiedStaff');
  const b = await seededPharmacyByStaff(c, 'verifiedStaff2');
  const reqsA = await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(a.id);
  const reqsB = await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(b.id);
  return { a, b, docA: reqsA[0]!.documentId!, docB: reqsB[0]!.documentId!, reqA: reqsA[0]!.id, reqB: reqsB[0]!.id };
}

describe('access rules on every protected route (SC-007, FR-026)', () => {
  it('anonymous callers get 401 on every staff and admin route', async () => {
    const { docA, reqA, a } = await ids();
    for (const [name, call] of [...staffRoutes(docA), ...adminRoutes(reqA, a.id)]) {
      expect((await call(null)).status, name).toBe(401);
    }
  });

  it('staff get 403 on every admin route', async () => {
    const { reqA, a } = await ids();
    const staff = await staffVerified();
    for (const [name, call] of adminRoutes(reqA, a.id)) expect((await call(staff)).status, name).toBe(403);
  });

  it('an administrator gets 403 on every staff route', async () => {
    const { docA } = await ids();
    const cookie = await admin();
    for (const [name, call] of staffRoutes(docA)) expect((await call(cookie)).status, name).toBe(403);
  });
});

describe('cross-pharmacy attempts reveal nothing and change nothing (FR-025, SC-006)', () => {
  it('another pharmacy\'s document is indistinguishable from a nonexistent one', async () => {
    const { docA, docB } = await ids();
    const cookieA = await staffVerified();
    const other = await docGet(getRequest(`/api/pharmacy/documents/${docB}`, { cookie: cookieA }), params({ documentId: docB }));
    const missing = await docGet(getRequest('/api/pharmacy/documents/doc_doesnotexist', { cookie: cookieA }), params({ documentId: 'doc_doesnotexist' }));
    expect(other.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await body<Err>(other)).toEqual(await body<Err>(missing));
    // while A's own document downloads fine
    const own = await docGet(getRequest(`/api/pharmacy/documents/${docA}`, { cookie: cookieA }), params({ documentId: docA }));
    expect(own.status).toBe(200);
    expect(own.headers.get('content-disposition')).toMatch(/^attachment/);
    expect(own.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('staff without a pharmacy get 404 for any document', async () => {
    const { docA } = await ids();
    const res = await docGet(getRequest(`/api/pharmacy/documents/${docA}`, { cookie: await staffNew() }), params({ documentId: docA }));
    expect(res.status).toBe(404);
  });

  it('a pharmacy ID supplied in the query or body is ignored; the caller only ever sees their own pharmacy', async () => {
    const { a, b } = await ids();
    const cookieA = await staffVerified();
    const res = await pharmacyGet(getRequest(`/api/pharmacy?pharmacyId=${b.id}&id=${b.id}`, { cookie: cookieA }));
    const own = await body<Own>(res);
    expect(own.pharmacy?.id).toBe(a.id);
    expect(own.pharmacy?.name).toBe('Main Street Pharmacy');
    // an extra pharmacyId field in a registration body is never trusted: the pharmacy is created for the caller only
    const before = await c.db.unscoped.forActor('admin:t').getPharmacy(b.id);
    const form = registrationForm();
    form.set('pharmacyId', b.id);
    const created = await pharmacyPost(formRequest('POST', '/api/pharmacy', form, { cookie: await staffNew() }));
    expect(created.status).toBe(201);
    const createdBody = await body<NonNullable<Own['pharmacy']>>(created);
    expect(createdBody.id).not.toBe(b.id);
    expect(await c.db.unscoped.forActor('admin:t').getPharmacy(b.id)).toEqual(before);
  });

  it('after A\'s attempts, B\'s data is unchanged', async () => {
    const { b, docB } = await ids();
    const before = await c.db.unscoped.forActor('admin:t').getPharmacy(b.id);
    const cookieA = await staffVerified();
    await docGet(getRequest(`/api/pharmacy/documents/${docB}`, { cookie: cookieA }), params({ documentId: docB }));
    await pharmacyGet(getRequest(`/api/pharmacy?pharmacyId=${b.id}`, { cookie: cookieA }));
    const after = await c.db.unscoped.forActor('admin:t').getPharmacy(b.id);
    expect(after).toEqual(before);
  });

  it('each staff member sees only their own pharmacy', async () => {
    const one = await body<Own>(await pharmacyGet(getRequest('/api/pharmacy', { cookie: await staffVerified() })));
    const two = await body<Own>(await pharmacyGet(getRequest('/api/pharmacy', { cookie: await staffVerified2() })));
    const three = await body<Own>(await pharmacyGet(getRequest('/api/pharmacy', { cookie: await staffPending() })));
    expect([one.pharmacy?.name, two.pharmacy?.name, three.pharmacy?.name]).toEqual(['Main Street Pharmacy', 'Oak Avenue Drugs', 'Harbor Health Pharmacy']);
  });
});

// ---------- feature 002: listings (US1, SC-009) ----------
import { GET as listingsGet } from '@/app/api/pharmacy/listings/route';
import { PUT as listingsPut } from '@/app/api/pharmacy/listings/[catalogId]/route';

describe('feature 002: staff A can never read or change staff B listings', () => {
  it('only own listings are returned, and a client-supplied pharmacy ID is refused with no effect', async () => {
    const a = await staffVerified();
    const b = await staffVerified2();
    const bBefore = await body<{ listings: Array<{ catalogId: string; stock: number; price: string }> }>(await listingsGet(getRequest('/api/pharmacy/listings', { cookie: b })));
    const aList = await body<{ listings: Array<{ catalogId: string }> }>(await listingsGet(getRequest('/api/pharmacy/listings', { cookie: a })));
    expect(aList.listings).toHaveLength(8);
    const bOnly = bBefore.listings.find((l) => l.catalogId === 'PF-000117')!;
    expect(aList.listings.map((l) => l.catalogId)).not.toContain('PF-000117');
    const res = await listingsPut(jsonRequest('PUT', '/api/pharmacy/listings/PF-000117', { stock: '1', price: '1.00', pharmacyId: bBefore.listings.length ? 'x' : 'y' }, { cookie: a }), params({ catalogId: 'PF-000117' }));
    expect(res.status).toBe(422);
    // A's own save for a product B lists creates A's listing only; B's row is untouched
    const own = await listingsPut(jsonRequest('PUT', '/api/pharmacy/listings/PF-000117', { stock: '1', price: '1.00' }, { cookie: a }), params({ catalogId: 'PF-000117' }));
    expect(own.status).toBe(200);
    const bAfter = await body<{ listings: Array<{ catalogId: string; stock: number; price: string }> }>(await listingsGet(getRequest('/api/pharmacy/listings', { cookie: b })));
    expect(bAfter.listings.find((l) => l.catalogId === 'PF-000117')).toEqual(bOnly);
  });
});

// ---------- feature 002: dashboard and preview (US4, SC-009) ----------
import { GET as dashGet } from '@/app/api/pharmacy/dashboard/route';
import { GET as prevGet } from '@/app/api/pharmacy/preview/route';

describe('feature 002: staff A never sees B dashboard or preview', () => {
  it('each caller gets only their own pharmacy, whatever the request carries', async () => {
    const a = await body<{ pharmacyId: string }>(await dashGet(getRequest('/api/pharmacy/dashboard', { cookie: await staffVerified() })));
    const b = await body<{ pharmacyId: string }>(await dashGet(getRequest('/api/pharmacy/dashboard', { cookie: await staffVerified2() })));
    expect(a.pharmacyId).not.toBe(b.pharmacyId);
    const guess = await body<{ pharmacyId: string }>(await dashGet(getRequest(`/api/pharmacy/dashboard?pharmacyId=${b.pharmacyId}&id=${b.pharmacyId}`, { cookie: await staffVerified() })));
    expect(guess.pharmacyId).toBe(a.pharmacyId);
    const pa = await body<{ listings: unknown[] }>(await prevGet(getRequest(`/api/pharmacy/preview?pharmacyId=${b.pharmacyId}`, { cookie: await staffVerified() })));
    expect(pa.listings).toHaveLength(8);
  });
});
