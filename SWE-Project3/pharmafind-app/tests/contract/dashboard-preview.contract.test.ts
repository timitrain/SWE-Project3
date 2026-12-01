import { beforeEach, describe, expect, it } from 'vitest';
import { GET as dashboardGet } from '@/app/api/pharmacy/dashboard/route';
import { GET as previewGet } from '@/app/api/pharmacy/preview/route';
import { body, getRequest } from '../helpers/request-builder';
import { admin, staffNew, staffPending, staffRejected, staffVerified, staffVerified2 } from '../helpers/session';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

type Dash = { pharmacyId: string; verificationStatus: string; freshness: { state: string; text: string; staleAfterHours: number }; feed: { configured: boolean; enabled: boolean } };
type Prev = { visibleToConsumers: boolean; notVisibleReason: string | null; listings: Array<{ catalogId: string; price: string }>; verified: boolean };
type Err = { error: { code: string } };

describe('GET /api/pharmacy/dashboard and /preview (US4)', () => {
  it('401 anonymous, 403 admin, 409 no_pharmacy', async () => {
    for (const [route, path] of [[dashboardGet, '/api/pharmacy/dashboard'], [previewGet, '/api/pharmacy/preview']] as const) {
      expect((await route(getRequest(path))).status).toBe(401);
      expect((await route(getRequest(path, { cookie: await admin() }))).status).toBe(403);
      const none = await route(getRequest(path, { cookie: await staffNew() }));
      expect(none.status).toBe(409);
      expect((await body<Err>(none)).error.code).toBe('no_pharmacy');
    }
  });

  it('staff of pending, verified and rejected pharmacies each get their own data (FR-029)', async () => {
    const pending = await body<Dash>(await dashboardGet(getRequest('/api/pharmacy/dashboard', { cookie: await staffPending() })));
    expect(pending.verificationStatus).toBe('pending');
    const verified = await body<Dash>(await dashboardGet(getRequest('/api/pharmacy/dashboard', { cookie: await staffVerified() })));
    expect(verified).toMatchObject({ verificationStatus: 'verified', freshness: { state: 'fresh', staleAfterHours: 24 } });
    const rejected = await body<Dash>(await dashboardGet(getRequest('/api/pharmacy/dashboard', { cookie: await staffRejected() })));
    expect(rejected.verificationStatus).toBe('rejected');
    expect(new Set([pending.pharmacyId, verified.pharmacyId, rejected.pharmacyId]).size).toBe(3);
  });

  it('the preview of an unverified pharmacy states that consumers cannot see it', async () => {
    const p = await body<Prev>(await previewGet(getRequest('/api/pharmacy/preview', { cookie: await staffPending() })));
    expect(p).toMatchObject({ visibleToConsumers: false, verified: false });
    expect(p.notVisibleReason).toBeTruthy();
    const v = await body<Prev>(await previewGet(getRequest('/api/pharmacy/preview', { cookie: await staffVerified() })));
    expect(v).toMatchObject({ visibleToConsumers: true, notVisibleReason: null });
    expect(v.listings.every((l) => /^\d+\.\d\d$/.test(l.price))).toBe(true);
  });

  it('accepts no pharmacy ID: a query value is ignored and never selects another pharmacy (FR-026, SC-009)', async () => {
    const mine = await body<Dash>(await dashboardGet(getRequest('/api/pharmacy/dashboard', { cookie: await staffVerified() })));
    const other = await body<Dash>(await dashboardGet(getRequest('/api/pharmacy/dashboard', { cookie: await staffVerified2() })));
    const tampered = await body<Dash>(await dashboardGet(getRequest(`/api/pharmacy/dashboard?pharmacyId=${other.pharmacyId}`, { cookie: await staffVerified() })));
    expect(tampered.pharmacyId).toBe(mine.pharmacyId);
    expect(other.feed.enabled).toBe(true);
    expect(mine.feed.enabled).toBe(false);
    const prev = await body<Prev>(await previewGet(getRequest(`/api/pharmacy/preview?pharmacyId=${other.pharmacyId}`, { cookie: await staffVerified() })));
    expect(prev.listings).toHaveLength(8);
  });
});
