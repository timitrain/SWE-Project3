import { beforeEach, describe, expect, it } from 'vitest';
import { GET, POST } from '@/app/api/pharmacy/route';
import { EXE_BYTES, JPEG_BYTES, KNOWN_ADDRESS, PDF_BYTES, PNG_BYTES, registrationForm, UNKNOWN_ADDRESS } from '../helpers/fixtures';
import { body, formRequest, getRequest, jsonRequest } from '../helpers/request-builder';
import { admin, staffNew, staffVerified } from '../helpers/session';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;

beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

type ErrBody = { error: { code: string; fields?: Record<string, string> } };
type Own = { pharmacy: null | { verificationStatus: string; liveToConsumers: boolean; locationStatus: string; accessibilityClaimed: string; accessibilityReviewed: string | null; documentId: string | null } };

const post = (cookie: string | null, form: FormData) => POST(formRequest('POST', '/api/pharmacy', form, { cookie }));

describe('access rules', () => {
  it('anonymous gets 401 on GET and POST', async () => {
    expect((await GET(getRequest('/api/pharmacy'))).status).toBe(401);
    expect((await post(null, registrationForm())).status).toBe(401);
  });
  it('an administrator gets 403 on GET and POST', async () => {
    const cookie = await admin();
    expect((await GET(getRequest('/api/pharmacy', { cookie }))).status).toBe(403);
    expect((await post(cookie, registrationForm())).status).toBe(403);
  });
  it('rejects JSON bodies on the upload route (415)', async () => {
    const cookie = await staffNew();
    expect((await POST(jsonRequest('POST', '/api/pharmacy', { name: 'x' }, { cookie }))).status).toBe(415);
  });
});

describe('GET /api/pharmacy', () => {
  it('returns null for staff without a pharmacy', async () => {
    const cookie = await staffNew();
    expect(await body(await GET(getRequest('/api/pharmacy', { cookie })))).toEqual({ pharmacy: null });
  });
  it('returns the caller\'s own pharmacy status for verified staff', async () => {
    const cookie = await staffVerified();
    const b = await body<Own>(await GET(getRequest('/api/pharmacy', { cookie })));
    expect(b.pharmacy).toMatchObject({ verificationStatus: 'verified', liveToConsumers: true, accessibilityReviewed: 'yes' });
  });
});

describe('POST /api/pharmacy (registration)', () => {
  it('saves a valid registration as pending, not live, with a document', async () => {
    const cookie = await staffNew();
    const res = await post(cookie, registrationForm({ accessibility: 'yes' }));
    expect(res.status).toBe(201);
    const b = await body<NonNullable<Own['pharmacy']>>(res);
    expect(b).toMatchObject({ verificationStatus: 'pending', liveToConsumers: false, locationStatus: 'confirmed', accessibilityClaimed: 'yes', accessibilityReviewed: null });
    expect(b.documentId).toBeTruthy();
    const again = await body<Own>(await GET(getRequest('/api/pharmacy', { cookie })));
    expect(again.pharmacy?.verificationStatus).toBe('pending');
    expect((await c.db.directory.listVerified()).map((p) => p.name)).not.toContain('Maple Drive Pharmacy');
  });

  it('defaults accessibility to unknown and accepts only yes, no or unknown', async () => {
    const cookie = await staffNew();
    const bad = await post(cookie, registrationForm({ accessibility: 'maybe' }));
    expect(bad.status).toBe(422);
    expect((await body<ErrBody>(bad)).error.fields).toHaveProperty('accessibility');
    const ok = await post(cookie, registrationForm());
    expect((await body<NonNullable<Own['pharmacy']>>(ok)).accessibilityClaimed).toBe('unknown');
  });

  it('reports every missing field together and saves nothing', async () => {
    const cookie = await staffNew();
    const before = c.storage.count();
    const form = new FormData();
    const res = await post(cookie, form);
    expect(res.status).toBe(422);
    const fields = (await body<ErrBody>(res)).error.fields ?? {};
    for (const f of ['name', 'phone', 'address', 'licenseNumber', 'licenseDocument']) expect(fields).toHaveProperty(f);
    expect(c.storage.count()).toBe(before);
    expect((await body<Own>(await GET(getRequest('/api/pharmacy', { cookie })))).pharmacy).toBeNull();
  });

  it('refuses an address that cannot be found, with nothing saved or stored', async () => {
    const cookie = await staffNew();
    const before = c.storage.count();
    const res = await post(cookie, registrationForm({ address: UNKNOWN_ADDRESS }));
    expect(res.status).toBe(422);
    expect((await body<ErrBody>(res)).error.fields).toHaveProperty('address');
    expect(c.storage.count()).toBe(before);
    expect((await body<Own>(await GET(getRequest('/api/pharmacy', { cookie })))).pharmacy).toBeNull();
  });

  it('rejects unreadable address JSON and incomplete addresses', async () => {
    const cookie = await staffNew();
    const f = registrationForm();
    f.set('address', '{nope');
    expect((await post(cookie, f)).status).toBe(422);
    expect((await post(cookie, registrationForm({ address: { ...KNOWN_ADDRESS, city: '' } }))).status).toBe(422);
  });

  it.each([
    ['text file', new TextEncoder().encode('just some text'), 'license.pdf', 'application/pdf'],
    ['renamed executable', EXE_BYTES, 'license.pdf', 'application/pdf'],
    ['empty file', new Uint8Array(0), 'license.pdf', 'application/pdf'],
  ])('refuses a %s as the license document', async (_name, bytes, name, type) => {
    const cookie = await staffNew();
    const before = c.storage.count();
    const res = await post(cookie, registrationForm({ file: { bytes, name, type } }));
    expect(res.status).toBe(422);
    expect((await body<ErrBody>(res)).error.fields).toHaveProperty('licenseDocument');
    expect(c.storage.count()).toBe(before);
  });

  it('accepts PDF, JPEG and PNG documents', async () => {
    for (const [bytes, name, type] of [
      [PDF_BYTES, 'a.pdf', 'application/pdf'],
      [JPEG_BYTES, 'a.jpg', 'image/jpeg'],
      [PNG_BYTES, 'a.png', 'image/png'],
    ] as const) {
      const fresh = await createTestContainer();
      installContainer(fresh);
      const cookie = await staffNew();
      expect((await post(cookie, registrationForm({ file: { bytes, name, type } }))).status).toBe(201);
    }
  });

  it('enforces the 4 MB limit: exactly 4 MB is accepted, one byte more is refused', async () => {
    const limit = 4 * 1024 * 1024;
    const make = (size: number) => {
      const b = new Uint8Array(size);
      b.set(PDF_BYTES);
      return b;
    };
    const cookie = await staffNew();
    const tooBig = await post(cookie, registrationForm({ file: { bytes: make(limit + 1), name: 'big.pdf', type: 'application/pdf' } }));
    expect(tooBig.status).toBe(422);
    expect((await body<ErrBody>(tooBig)).error.fields?.licenseDocument).toMatch(/4 MB/);
    const exact = await post(cookie, registrationForm({ file: { bytes: make(limit), name: 'ok.pdf', type: 'application/pdf' } }));
    expect(exact.status).toBe(201);
  });

  it('refuses a second pharmacy for the same account (409)', async () => {
    const cookie = await staffNew();
    expect((await post(cookie, registrationForm())).status).toBe(201);
    expect((await post(cookie, registrationForm({ name: 'Second Pharmacy' }))).status).toBe(409);
    const verified = await staffVerified();
    expect((await post(verified, registrationForm())).status).toBe(409);
  });
});
