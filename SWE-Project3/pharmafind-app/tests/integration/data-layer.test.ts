import { beforeEach, describe, expect, it } from 'vitest';
import type { Account, LicenseDocument, Pharmacy, VerificationRequest } from '@/data/db/entities';
import { createMemoryDatabase } from '@/data/db/memory';
import { createPharmacyScope, type Database } from '@/data/db/ports';
import { DemoClock } from '@/shared/clock';
import { RandomIdGenerator } from '@/shared/ids';

const clock = new DemoClock(new Date('2026-11-29T12:00:00Z'));
const ids = new RandomIdGenerator();
let db: Database;

function account(email: string, role: Account['role'] = 'staff'): Account {
  return { id: ids.next('acc'), email, passwordHash: 'h', role, confirmedAt: clock.now(), expiresAt: null, sessionVersion: 1, failedLoginCount: 0, lockedUntil: null, pharmacyId: null, createdAt: clock.now() };
}

async function registerFor(acc: Account, name: string) {
  const pharmacyId = ids.next('ph');
  const requestId = ids.next('req');
  const documentId = ids.next('doc');
  const pharmacy: Pharmacy = {
    id: pharmacyId, ownerAccountId: acc.id, name, phone: '2145550100', contactEmail: null,
    address: { line1: '1 A St', city: 'Lakeside', state: 'TX', postalCode: '75001' }, licenseNumber: 'PH-TX-100234',
    location: null, locationStatus: 'not_yet_confirmed', locationRetryAt: null, accessibilityClaimed: 'unknown', accessibilityReviewed: null,
    accessibilityPendingReview: null, verificationStatus: 'pending', latestRejectionReason: null, verifiedAt: null,
    createdAt: clock.now(), updatedAt: clock.now(), version: 1,
  };
  const request: VerificationRequest = {
    id: requestId, pharmacyId, kind: 'registration', status: 'pending', submittedAt: clock.now(),
    submission: { name, phone: '2145550100', contactEmail: null, address: pharmacy.address, licenseNumber: 'PH-TX-100234', accessibility: 'unknown' },
    currentReviewedAccessibility: null, requestedAccessibility: null, documentId, registryResult: null, decidedBy: null, decidedAt: null,
    reason: null, overrideReason: null, revokedBy: null, revokedAt: null, revokeReason: null, version: 1,
  };
  const document: LicenseDocument = { id: documentId, requestId, pharmacyId, fileName: 'l.pdf', mimeType: 'application/pdf', sizeBytes: 5, storagePath: 'files/x', sha256: 'abc', uploadedAt: clock.now() };
  await db.scoped.registerPharmacy(acc.id, { pharmacy, request, document });
  return { pharmacyId, requestId, documentId, scope: createPharmacyScope(acc.id, pharmacyId) };
}

beforeEach(() => {
  db = createMemoryDatabase(clock, ids);
});

describe('accounts', () => {
  it('rejects a duplicate email case-insensitively', async () => {
    await db.accounts.create(account('a@b.co'));
    await expect(db.accounts.create(account('A@B.CO'))).rejects.toMatchObject({ code: 'conflict' });
  });
  it('lists unconfirmed accounts past their expiry', async () => {
    const a = { ...account('x@y.co'), confirmedAt: null, expiresAt: new Date(clock.now().getTime() - 1000) };
    await db.accounts.create(a);
    expect((await db.accounts.listUnconfirmedExpired(clock.now())).map((x) => x.id)).toEqual([a.id]);
  });
});

describe('scoped access isolates pharmacies (constitution Principle II)', () => {
  it('staff A cannot read or change pharmacy B through any scoped method', async () => {
    const accA = await db.accounts.create(account('a@x.co'));
    const accB = await db.accounts.create(account('b@x.co'));
    const a = await registerFor(accA, 'Pharmacy A');
    const b = await registerFor(accB, 'Pharmacy B');

    // A scope pointing at B's pharmacy with A's account is not a valid scope (wrong owner): nothing is visible.
    const forged = createPharmacyScope(accA.id, b.pharmacyId);
    expect(await db.scoped.getPharmacy(forged)).toBeNull();
    expect(await db.scoped.listRequests(forged)).toEqual([]);
    expect(await db.scoped.getRequest(forged, b.requestId)).toBeNull();
    expect(await db.scoped.getDocument(forged, b.documentId)).toBeNull();
    await expect(db.scoped.submitChange(forged, { expectedVersion: 1, patch: { phone: '000' } })).rejects.toMatchObject({ code: 'not_found' });

    // A's valid scope cannot see B's request or document by ID.
    expect(await db.scoped.getRequest(a.scope, b.requestId)).toBeNull();
    expect(await db.scoped.getDocument(a.scope, b.documentId)).toBeNull();
    expect((await db.scoped.getPharmacy(a.scope))?.name).toBe('Pharmacy A');
    expect((await db.scoped.getPharmacy(b.scope))?.name).toBe('Pharmacy B');
  });

  it('a stale version is a conflict and a second pharmacy per account is refused', async () => {
    const acc = await db.accounts.create(account('c@x.co'));
    const r = await registerFor(acc, 'Pharmacy C');
    await db.scoped.submitChange(r.scope, { expectedVersion: 1, patch: { phone: '2145550111' } });
    await expect(db.scoped.submitChange(r.scope, { expectedVersion: 1, patch: { phone: '2145550122' } })).rejects.toMatchObject({ code: 'conflict' });
    await expect(registerFor(acc, 'Another')).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('unscoped access is explicit and audited', () => {
  it('requires an actor and writes an audit entry for each call', async () => {
    const acc = await db.accounts.create(account('d@x.co'));
    const r = await registerFor(acc, 'Pharmacy D');
    // @ts-expect-error an actor is mandatory
    expect(() => db.unscoped.forActor('nobody')).toThrow();
    const handle = db.unscoped.forActor('admin:adm_1');
    await handle.getRequest(r.requestId);
    await handle.listRequests({ status: 'pending' });
    const audit = await db.audit.list();
    expect(audit.map((e) => e.action)).toEqual(['get_request', 'list_requests']);
    expect(audit.every((e) => e.actor === 'admin:adm_1')).toBe(true);
  });

  it('two concurrent decisions on one request yield exactly one winner (FR-029, research R-12)', async () => {
    const acc = await db.accounts.create(account('e@x.co'));
    const r = await registerFor(acc, 'Pharmacy E');
    const h1 = db.unscoped.forActor('admin:adm_1');
    const h2 = db.unscoped.forActor('admin:adm_2');
    const decide = (h: typeof h1, status: 'approved' | 'rejected') =>
      h.decide({
        requestId: r.requestId,
        expectedRequestVersion: 1,
        requestPatch: { status, decidedAt: clock.now() },
        pharmacyPatch: { verificationStatus: status === 'approved' ? 'verified' : 'rejected' },
        auditAction: 'decide',
      });
    const [x, y] = await Promise.all([decide(h1, 'approved'), decide(h2, 'rejected')]);
    expect([x.kind, y.kind].sort()).toEqual(['conflict', 'ok']);
    const final = await h1.getRequest(r.requestId);
    expect(final?.version).toBe(2);
  });

  it('revoke only succeeds for a verified pharmacy at the expected version', async () => {
    const acc = await db.accounts.create(account('f@x.co'));
    const r = await registerFor(acc, 'Pharmacy F');
    const h = db.unscoped.forActor('admin:adm_1');
    const input = { pharmacyId: r.pharmacyId, expectedPharmacyVersion: 1, pharmacyPatch: { verificationStatus: 'rejected' as const }, requestId: r.requestId, requestPatch: { revokeReason: 'x' } };
    expect((await h.revoke(input)).kind).toBe('conflict'); // still pending
  });
});

describe('public directory', () => {
  it('lists verified pharmacies only and exposes only the reviewed accessibility value', async () => {
    const acc = await db.accounts.create(account('g@x.co'));
    const r = await registerFor(acc, 'Pharmacy G');
    expect(await db.directory.listVerified()).toEqual([]);
    await db.scoped.submitChange(r.scope, { expectedVersion: 1, patch: { verificationStatus: 'verified', accessibilityClaimed: 'yes' } });
    const rows = await db.directory.listVerified();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.accessibility).toBeNull(); // claim 'yes' is not reviewed
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual(['accessibility', 'address', 'id', 'name', 'phone']);
  });
});
