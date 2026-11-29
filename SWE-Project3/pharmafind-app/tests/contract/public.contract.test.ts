import { beforeEach, describe, expect, it } from 'vitest';
import { GET } from '@/app/api/public/pharmacies/route';
import { body, getRequest } from '../helpers/request-builder';
import { seededPending, seededPharmacyByStaff } from '../helpers/scenarios';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

type Row = { id: string; name: string; verified: boolean; accessibility: string | null; address: unknown; phone: string };
const list = async () => (await body<{ pharmacies: Row[] }>(await GET(getRequest('/api/public/pharmacies')))).pharmacies;

describe('GET /api/public/pharmacies (FR-023, FR-023a, FR-024)', () => {
  it('works without a session and lists only the verified pharmacies, each flagged verified', async () => {
    const res = await GET(getRequest('/api/public/pharmacies'));
    expect(res.status).toBe(200);
    const rows = (await body<{ pharmacies: Row[] }>(res)).pharmacies;
    expect(rows.map((r) => r.name).sort()).toEqual(['Main Street Pharmacy', 'Oak Avenue Drugs']);
    expect(rows.every((r) => r.verified === true)).toBe(true);
  });

  it('never lists pending or rejected pharmacies', async () => {
    const names = (await list()).map((r) => r.name);
    expect(names).not.toContain('Harbor Health Pharmacy'); // pending
    expect(names).not.toContain('River Road Rx'); // rejected
  });

  it('exposes only public fields: no license number, owner, documents or claims', async () => {
    const rows = await list();
    for (const r of rows) expect(Object.keys(r).sort()).toEqual(['accessibility', 'address', 'id', 'name', 'phone', 'verified']);
    const text = JSON.stringify(rows);
    expect(text).not.toMatch(/PH-TX|license|owner|document|ownerAccountId|claimed|pending/i);
  });

  it('shows only the administrator-reviewed accessibility value (yes, no), never an unreviewed claim', async () => {
    const byName = Object.fromEntries((await list()).map((r) => [r.name, r.accessibility]));
    expect(byName['Main Street Pharmacy']).toBe('yes');
    expect(byName['Oak Avenue Drugs']).toBe('no');
  });

  it('a verified pharmacy with no reviewed value shows null (no information), not "accessible"', async () => {
    const ph = await seededPharmacyByStaff(c, 'verifiedStaff');
    const scope = { accountId: ph.ownerAccountId, pharmacyId: ph.id } as never;
    await c.db.scoped.submitChange(scope, { expectedVersion: ph.version, patch: { accessibilityReviewed: null, accessibilityClaimed: 'yes' } });
    const row = (await list()).find((r) => r.id === ph.id);
    expect(row?.accessibility).toBeNull();
  });

  it('is cached for at most 30 seconds', async () => {
    const res = await GET(getRequest('/api/public/pharmacies'));
    expect(res.headers.get('cache-control')).toMatch(/s-maxage=30/);
    expect(res.headers.get('cache-control')).not.toMatch(/s-maxage=([4-9]\d|\d{3,})/);
  });

  it('reflects approval and revocation straight away', async () => {
    const pending = await seededPending(c);
    await c.verification.decide('adm_1', pending.id, { decision: 'approve' });
    expect((await list()).map((r) => r.name)).toContain('Harbor Health Pharmacy');
    await c.verification.revoke('adm_1', pending.pharmacyId, 'License suspended.');
    expect((await list()).map((r) => r.name)).not.toContain('Harbor Health Pharmacy');
  });
});
