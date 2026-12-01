import { beforeEach, describe, expect, it } from 'vitest';
import { DELETE as feedDelete, GET as feedGet, PUT as feedPut } from '@/app/api/pharmacy/feed/route';
import { body, getRequest, jsonRequest } from '../helpers/request-builder';
import { admin, staffNew, staffPending, staffRejected, staffVerified, staffVerified2 } from '../helpers/session';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

type Feed = { configured: boolean; enabled: boolean; address: string | null; intervalMinutes: number | null; credentialHint: string | null; testOutcome: string | null; message: string | null };
type Err = { error: { code: string; fields?: Record<string, string> } };

const put = (cookie: string | null, payload: unknown) => feedPut(jsonRequest('PUT', '/api/pharmacy/feed', payload, { cookie }));
const ADDR = 'https://pos.demo/feeds/lakeside';

describe('PUT /api/pharmacy/feed (US3)', () => {
  it('200 when the test passes and the feed is enabled; the key is never returned', async () => {
    const secret = 'API-SECRET-KEY-4321';
    const res = await put(await staffPending(), { address: ADDR, intervalMinutes: 60, credential: secret });
    expect(res.status).toBe(200);
    const f = await body<Feed>(res);
    expect(f).toMatchObject({ configured: true, enabled: true, testOutcome: 'passed', credentialHint: '••••••••4321' });
    expect(JSON.stringify(f)).not.toContain(secret);
    const got = await feedGet(getRequest('/api/pharmacy/feed', { cookie: await staffPending() }));
    expect(JSON.stringify(await got.json())).not.toContain(secret);
  });

  it('422 with testOutcome when the test does not pass (refused or unavailable)', async () => {
    const refused = await put(await staffPending(), { address: 'https://pos.demo/feeds/refuses-key', intervalMinutes: 60 });
    expect(refused.status).toBe(422);
    expect(await body<Feed>(refused)).toMatchObject({ enabled: false, testOutcome: 'refused' });
    const silent = await put(await staffPending(), { address: 'https://pos.demo/feeds/never-answers', intervalMinutes: 60 });
    expect(silent.status).toBe(422);
    expect((await body<Feed>(silent)).testOutcome).toBe('unavailable');
  });

  it('400-class validation names the field', async () => {
    const cookie = await staffPending();
    for (const [payload, field] of [
      [{ address: 'http://x.example/feed', intervalMinutes: 60 }, 'address'],
      [{ address: ADDR, intervalMinutes: 14 }, 'intervalMinutes'],
      [{ address: ADDR, intervalMinutes: 1441 }, 'intervalMinutes'],
      [{ address: ADDR, intervalMinutes: '60' }, 'intervalMinutes'],
      [{ address: 5, intervalMinutes: 60 }, 'address'],
      [{ address: ADDR, intervalMinutes: 60, credential: '' }, 'credential'],
    ] as const) {
      const res = await put(cookie, payload);
      expect(res.status, JSON.stringify(payload)).toBe(422);
      expect((await body<Err>(res)).error.fields?.[field]).toBeTruthy();
    }
    const extra = await put(cookie, { address: ADDR, intervalMinutes: 60, pharmacyId: 'ph_other' });
    expect(extra.status).toBe(422);
  });

  it('omitting credential keeps the stored key and null removes it', async () => {
    const cookie = await staffPending();
    await put(cookie, { address: ADDR, intervalMinutes: 60, credential: 'KEEP-ME-0001' });
    expect((await body<Feed>(await put(cookie, { address: ADDR, intervalMinutes: 30 }))).credentialHint).toMatch(/0001$/);
    expect((await body<Feed>(await put(cookie, { address: ADDR, intervalMinutes: 30, credential: null }))).credentialHint).toBeNull();
  });

  it('GET returns an unconfigured state, and DELETE disables the feed', async () => {
    const cookie = await staffVerified();
    expect(await body<Feed>(await feedGet(getRequest('/api/pharmacy/feed', { cookie })))).toMatchObject({ configured: false, enabled: false });
    expect((await feedDelete(jsonRequest('DELETE', '/api/pharmacy/feed', undefined, { cookie }))).status).toBe(404);
    await put(cookie, { address: ADDR, intervalMinutes: 60 });
    const off = await feedDelete(jsonRequest('DELETE', '/api/pharmacy/feed', undefined, { cookie }));
    expect(off.status).toBe(200);
    expect(await body<Feed>(off)).toMatchObject({ enabled: false, configured: true });
  });
});

describe('access and isolation on /api/pharmacy/feed (FR-026, FR-027, SC-009)', () => {
  it('401 anonymous, 403 admin, 409 no_pharmacy', async () => {
    expect((await feedGet(getRequest('/api/pharmacy/feed'))).status).toBe(401);
    expect((await put(null, { address: ADDR, intervalMinutes: 60 })).status).toBe(401);
    expect((await feedGet(getRequest('/api/pharmacy/feed', { cookie: await admin() }))).status).toBe(403);
    expect((await put(await admin(), { address: ADDR, intervalMinutes: 60 })).status).toBe(403);
    expect((await feedDelete(jsonRequest('DELETE', '/api/pharmacy/feed', undefined, { cookie: await admin() }))).status).toBe(403);
    const none = await feedGet(getRequest('/api/pharmacy/feed', { cookie: await staffNew() }));
    expect(none.status).toBe(409);
    expect((await body<Err>(none)).error.code).toBe('no_pharmacy');
  });

  it('staff of pending, verified and rejected pharmacies manage their own feed (FR-029)', async () => {
    for (const cookie of [await staffPending(), await staffVerified(), await staffRejected()]) {
      expect((await put(cookie, { address: ADDR, intervalMinutes: 60 })).status).toBe(200);
    }
  });

  it("staff cannot see or change another pharmacy's feed", async () => {
    const other = await body<Feed>(await feedGet(getRequest('/api/pharmacy/feed', { cookie: await staffVerified2() })));
    expect(other).toMatchObject({ configured: true, enabled: true });
    const mine = await body<Feed>(await feedGet(getRequest('/api/pharmacy/feed?pharmacyId=ph_x', { cookie: await staffVerified() })));
    expect(mine.configured).toBe(false);
    await put(await staffVerified(), { address: 'https://pos.demo/feeds/harbor', intervalMinutes: 120 });
    const stillOther = await body<Feed>(await feedGet(getRequest('/api/pharmacy/feed', { cookie: await staffVerified2() })));
    expect(stillOther).toMatchObject({ address: ADDR, intervalMinutes: 60 });
  });

  it('applies the same-origin check', async () => {
    const res = await feedPut(jsonRequest('PUT', '/api/pharmacy/feed', { address: ADDR, intervalMinutes: 60 }, { cookie: await staffVerified(), origin: 'http://evil.example' }));
    expect(res.status).toBe(403);
  });
});
