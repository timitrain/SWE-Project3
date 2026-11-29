import { beforeEach, describe, expect, it } from 'vitest';
import { createPharmacyScope } from '@/data/db/ports';
import { seededPharmacyByStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

async function scopeFor(staff: 'verifiedStaff' | 'verifiedStaff2') {
  const p = await seededPharmacyByStaff(c, staff);
  return { p, scope: createPharmacyScope(p.ownerAccountId, p.id) };
}

describe('scoped data access (constitution Principle II)', () => {
  it('scoped accessor methods never take a pharmacy ID: they use the scope only', async () => {
    const { p, scope } = await scopeFor('verifiedStaff');
    const { p: other } = await scopeFor('verifiedStaff2');
    // The only ID-like argument is a request or document ID, and it is checked against the scope.
    const mine = await c.db.scoped.listRequests(scope);
    expect(mine.every((r) => r.pharmacyId === p.id)).toBe(true);
    const otherReq = (await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(other.id))[0]!;
    expect(await c.db.scoped.getRequest(scope, otherReq.id)).toBeNull();
    expect(await c.db.scoped.getDocument(scope, otherReq.documentId!)).toBeNull();
  });

  it('a document is reachable only by its owner and by administrators', async () => {
    const { scope } = await scopeFor('verifiedStaff');
    const { p: other, scope: otherScope } = await scopeFor('verifiedStaff2');
    const otherReq = (await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(other.id))[0]!;
    await expect(c.ownPharmacy.getOwnDocument(scope, otherReq.documentId!)).rejects.toMatchObject({ code: 'not_found' });
    const own = await c.ownPharmacy.getOwnDocument(otherScope, otherReq.documentId!);
    expect(own.bytes.byteLength).toBeGreaterThan(0);
    const viaAdmin = await c.verification.getDocument('adm_1', otherReq.id);
    expect(viaAdmin.bytes.byteLength).toBe(own.bytes.byteLength);
  });

  it('unscoped access without an explicit actor is impossible, and administrator and job access is audited', async () => {
    expect(() => c.db.unscoped.forActor('' as never)).toThrow();
    expect(() => c.db.unscoped.forActor('someone' as never)).toThrow();
    const { p } = await scopeFor('verifiedStaff');
    await c.verification.open('adm_7', (await c.db.unscoped.forActor('system:test').listRequestsForPharmacy(p.id))[0]!.id);
    await c.scheduler.runJob('retry-geocoding');
    const audit = await c.db.audit.list();
    expect(audit.some((e) => e.actor === 'admin:adm_7')).toBe(true);
    expect(audit.some((e) => e.actor === 'system:retry-geocoding')).toBe(true);
  });

  it('a forged scope (right pharmacy, wrong owner) sees nothing', async () => {
    const { p } = await scopeFor('verifiedStaff');
    const { p: other } = await scopeFor('verifiedStaff2');
    const forged = createPharmacyScope(other.ownerAccountId, p.id);
    expect(await c.db.scoped.getPharmacy(forged)).toBeNull();
    expect(await c.ownPharmacy.getOwnView(forged)).toBeNull();
  });
});
