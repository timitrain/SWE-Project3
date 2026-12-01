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

// ---------- feature 002 ----------
import type { Import, StaleAlert, SyncRecord } from '@/data/db/entities';
import { REFERENCE_V1, REFERENCE_V2 } from '@/data/adapters/drug-reference/fixtures';

const sync = (pharmacyId: string, counts = true, importId: string | null = null): SyncRecord => ({ id: ids.next('syn'), pharmacyId, source: 'csv', at: clock.now(), counts, importId });
const imp = (pharmacyId: string, over: Partial<Import> = {}): Import => ({
  id: ids.next('imp'), pharmacyId, source: 'csv', startedAt: clock.now(), finishedAt: clock.now(), status: 'finished', outcome: 'accepted_fully',
  fileName: 'a.csv', sizeBytes: 10, totalRows: 1, rowsAccepted: 1, rowsRejected: 0, rejections: [], countsAsUpdate: true, message: null, createdAt: clock.now(), ...over,
});
const run = () => ({ id: ids.next('ref'), startedAt: clock.now(), finishedAt: clock.now() });

async function twoPharmacies() {
  const accA = await db.accounts.create(account('a002@x.co'));
  const accB = await db.accounts.create(account('b002@x.co'));
  const a = await registerFor(accA, 'Pharmacy A');
  const b = await registerFor(accB, 'Pharmacy B');
  return { a, b };
}

describe('feature 002 scoped data access (Principle II)', () => {
  it('listings, imports, sync and feed settings of B are unreachable from A', async () => {
    const { a, b } = await twoPharmacies();
    await db.dataAccess.upsertListing(b.scope, { catalogId: 'PF-000101', stock: 5, priceCents: 100, syncIfChanged: null });
    await db.dataAccess.commitImport(b.scope, { import: imp(b.pharmacyId), rows: [], sync: sync(b.pharmacyId, true) });
    const bImport = (await db.dataAccess.latestImports(b.scope)).csv.finished!;
    expect(await db.dataAccess.listListings(a.scope)).toEqual([]);
    expect(await db.dataAccess.getListing(a.scope, 'PF-000101')).toBeNull();
    expect(await db.dataAccess.getImport(a.scope, bImport.id)).toBeNull();
    expect((await db.dataAccess.latestImports(a.scope)).csv.finished).toBeNull();
    expect(await db.dataAccess.latestCountingSync(a.scope)).toBeNull();
    // a scope claiming A's identity with B's pharmacy ID is not accepted
    const forged = createPharmacyScope(a.scope.accountId, b.pharmacyId);
    await expect(db.dataAccess.listListings(forged)).rejects.toMatchObject({ code: 'not_found' });
    // writes carrying another pharmacy's ID are refused
    await expect(db.dataAccess.commitImport(a.scope, { import: imp(b.pharmacyId), rows: [{ catalogId: 'PF-000101', stock: 1, priceCents: 1 }], sync: sync(a.pharmacyId) })).rejects.toBeTruthy();
    expect((await db.dataAccess.getListing(b.scope, 'PF-000101'))?.stock).toBe(5);
  });
});

describe('feature 002 imports (FR-008b, FR-009)', () => {
  it('commitImport is all-or-nothing: a failure leaves listings, sync records and the previous import untouched', async () => {
    const { a } = await twoPharmacies();
    await db.dataAccess.upsertListing(a.scope, { catalogId: 'PF-000101', stock: 1, priceCents: 100, syncIfChanged: null });
    const first = await db.dataAccess.commitImport(a.scope, { import: imp(a.pharmacyId), rows: [{ catalogId: 'PF-000101', stock: 2, priceCents: 200 }], sync: sync(a.pharmacyId) });
    // The second commit is built with another pharmacy's sync record, so it throws before anything is written.
    await expect(
      db.dataAccess.commitImport(a.scope, { import: imp(a.pharmacyId), rows: [{ catalogId: 'PF-000101', stock: 9, priceCents: 900 }], sync: sync('someone-else') }),
    ).rejects.toBeTruthy();
    expect((await db.dataAccess.getListing(a.scope, 'PF-000101'))?.stock).toBe(2);
    expect((await db.dataAccess.latestImports(a.scope)).csv.finished?.id).toBe(first.id);
  });

  it('keeps only the latest finished and latest failed import per source; a failure never replaces the last finished one', async () => {
    const { a } = await twoPharmacies();
    const f1 = await db.dataAccess.commitImport(a.scope, { import: imp(a.pharmacyId), rows: [], sync: sync(a.pharmacyId) });
    await db.dataAccess.recordFailedImport(a.scope, imp(a.pharmacyId, { status: 'failed', outcome: null, message: 'x' }));
    let latest = await db.dataAccess.latestImports(a.scope);
    expect(latest.csv.finished?.id).toBe(f1.id);
    expect(latest.csv.failed).not.toBeNull();
    const f2 = await db.dataAccess.commitImport(a.scope, { import: imp(a.pharmacyId), rows: [], sync: sync(a.pharmacyId) });
    latest = await db.dataAccess.latestImports(a.scope);
    expect(latest.csv.finished?.id).toBe(f2.id);
    expect(latest.csv.failed).toBeNull();
    expect(await db.dataAccess.getImport(a.scope, f1.id)).toBeNull();
    // a feed import is kept separately from a CSV import
    await db.dataAccess.commitImport(a.scope, { import: imp(a.pharmacyId, { source: 'feed' }), rows: [], sync: sync(a.pharmacyId) });
    latest = await db.dataAccess.latestImports(a.scope);
    expect(latest.csv.finished?.id).toBe(f2.id);
    expect(latest.feed.finished).not.toBeNull();
  });

  it('recordFailedImport changes no listing and does not move the last successful update', async () => {
    const { a } = await twoPharmacies();
    await db.dataAccess.upsertListing(a.scope, { catalogId: 'PF-000101', stock: 4, priceCents: 400, syncIfChanged: null });
    await db.dataAccess.recordFailedImport(a.scope, imp(a.pharmacyId, { status: 'failed', outcome: null }));
    expect((await db.dataAccess.getListing(a.scope, 'PF-000101'))?.stock).toBe(4);
    expect(await db.dataAccess.latestCountingSync(a.scope)).toBeNull();
  });

  it('two concurrent commits are each applied whole and the later one stands', async () => {
    const { a } = await twoPharmacies();
    const rowsA = [{ catalogId: 'PF-000101', stock: 1, priceCents: 111 }, { catalogId: 'PF-000102', stock: 1, priceCents: 111 }];
    const rowsB = [{ catalogId: 'PF-000101', stock: 2, priceCents: 222 }, { catalogId: 'PF-000103', stock: 2, priceCents: 222 }];
    await Promise.all([
      db.dataAccess.commitImport(a.scope, { import: imp(a.pharmacyId), rows: rowsA, sync: sync(a.pharmacyId) }),
      db.dataAccess.commitImport(a.scope, { import: imp(a.pharmacyId), rows: rowsB, sync: sync(a.pharmacyId) }),
    ]);
    const l = await db.dataAccess.listListings(a.scope);
    expect(l.map((x) => x.catalogId)).toEqual(['PF-000101', 'PF-000102', 'PF-000103']);
    expect(l.find((x) => x.catalogId === 'PF-000101')?.priceCents).toBe(222);
  });

  it('upsertListing reports unchanged saves and writes the sync record only for changes', async () => {
    const { a } = await twoPharmacies();
    const r1 = await db.dataAccess.upsertListing(a.scope, { catalogId: 'PF-000101', stock: 3, priceCents: 10, syncIfChanged: { ...sync(a.pharmacyId), source: 'manual' } });
    expect(r1.changed).toBe(true);
    const r2 = await db.dataAccess.upsertListing(a.scope, { catalogId: 'PF-000101', stock: 3, priceCents: 10, syncIfChanged: { ...sync(a.pharmacyId), source: 'manual', at: new Date(clock.now().getTime() + 1000) } });
    expect(r2.changed).toBe(false);
    expect((await db.dataAccess.latestCountingSync(a.scope))?.at.getTime()).toBe(clock.now().getTime());
  });
});

describe('feature 002 catalog repository (FR-030 to FR-034)', () => {
  it('applyRefresh adds, updates, discontinues (never deletes) and reactivates', async () => {
    const r1 = await db.catalog.applyRefresh(REFERENCE_V1, run());
    expect(r1).toMatchObject({ outcome: 'succeeded', added: REFERENCE_V1.length, updated: 0, discontinued: 0 });
    const r2 = await db.catalog.applyRefresh(REFERENCE_V2, run());
    expect(r2.added).toBe(3);
    expect(r2.updated).toBe(2);
    expect(r2.discontinued).toBe(3);
    expect((await db.catalog.get('PF-000110'))?.status).toBe('discontinued');
    expect((await db.catalog.get('PF-000106'))?.packSize).toBe('150 mL bottle');
    expect((await db.catalog.get('PF-000112'))?.prescriptionOnly).toBe(false);
    const r3 = await db.catalog.applyRefresh(REFERENCE_V1, run());
    expect((await db.catalog.get('PF-000110'))?.status).toBe('active');
    expect(r3.discontinued).toBe(3); // the three v2 additions are no longer reported
    expect((await db.catalog.get('PF-000221'))?.status).toBe('discontinued');
  });

  it('a failed refresh is recorded and the catalog is unchanged', async () => {
    await db.catalog.applyRefresh(REFERENCE_V1, run());
    await db.catalog.recordFailedRefresh({ ...run(), failureKind: 'unavailable' });
    expect((await db.catalog.latestRefresh())?.outcome).toBe('failed');
    expect((await db.catalog.get('PF-000101'))?.status).toBe('active');
  });

  it('searches by brand, generic name and exact catalog ID, pages by 25', async () => {
    await db.catalog.applyRefresh(REFERENCE_V1, run());
    expect((await db.catalog.search('painease', null, 25)).items.every((p) => p.brandName.startsWith('Painease'))).toBe(true);
    expect((await db.catalog.search('IBUPROFEN', null, 25)).items.length).toBe(3);
    expect((await db.catalog.search('pf-000205', null, 25)).items.map((p) => p.catalogId)).toEqual(['PF-000205']);
    const p1 = await db.catalog.search('', null, 25);
    expect(p1.items).toHaveLength(25);
    expect(p1.next).not.toBeNull();
    const p2 = await db.catalog.search('', p1.next, 25);
    expect(p2.items.length).toBe(REFERENCE_V1.length - 25);
  });
});

describe('feature 002 system scope and stale alerts', () => {
  it('scopeFor works for system actors and is refused (never audited as allowed) for admins', async () => {
    const { a } = await twoPharmacies();
    const scope = await db.unscoped.forActor('system:test').scopeFor(a.pharmacyId);
    expect(scope?.pharmacyId).toBe(a.pharmacyId);
    expect((await db.audit.list()).some((e) => e.actor === 'system:test' && e.action === 'scope_for_pharmacy')).toBe(true);
    await expect(db.unscoped.forActor('admin:x').scopeFor(a.pharmacyId)).rejects.toThrow();
    expect(await db.unscoped.forActor('system:test').scopeFor('missing')).toBeNull();
  });

  it('createIfAbsent is unique among non-cancelled alerts; cancelPendingFor cancels the alert and its notification', async () => {
    const { a } = await twoPharmacies();
    const alert = (over: Partial<StaleAlert> = {}): StaleAlert => ({ id: ids.next('sal'), pharmacyId: a.pharmacyId, periodKey: '2026-11-28T00:00:00.000Z', status: 'pending', attempts: 0, notificationId: null, createdAt: clock.now(), sentAt: null, ...over });
    const first = await db.staleAlerts.createIfAbsent(alert());
    expect(first.created).toBe(true);
    const dup = await db.staleAlerts.createIfAbsent(alert());
    expect(dup.created).toBe(false);
    expect(dup.alert.id).toBe(first.alert.id);
    await db.outbox.add({ id: 'ntf_1', recipientAccountId: a.scope.accountId, type: 'stale_alert', subject: 's', body: 'b', status: 'pending', retryCount: 0, nextAttemptAt: clock.now(), relatedRequestId: null, relatedCodeId: null, relatedAlertId: first.alert.id, createdAt: clock.now(), sentAt: null });
    await db.staleAlerts.update(first.alert.id, { notificationId: 'ntf_1' });
    expect(await db.staleAlerts.cancelPendingFor(a.pharmacyId)).toBe(1);
    expect((await db.staleAlerts.get(first.alert.id))?.status).toBe('cancelled');
    expect((await db.outbox.findById('ntf_1'))?.status).toBe('cancelled');
    // a cancelled alert does not block a new one for the same period
    expect((await db.staleAlerts.createIfAbsent(alert())).created).toBe(true);
  });

  it('listVerifiedPharmaciesWithFreshness reports the first-verification time from the request history', async () => {
    const { a } = await twoPharmacies();
    const handle = db.unscoped.forActor('system:test');
    expect(await handle.listVerifiedPharmaciesWithFreshness()).toEqual([]); // pending pharmacies are not listed
    const [req] = await handle.listRequestsForPharmacy(a.pharmacyId);
    const decidedAt = new Date(clock.now().getTime() - 3_600_000);
    const out = await handle.decide({ requestId: req!.id, expectedRequestVersion: 1, requestPatch: { status: 'approved', decidedAt, decidedBy: 'admin:x' }, pharmacyPatch: { verificationStatus: 'verified', verifiedAt: decidedAt }, auditAction: 'approve' });
    expect(out.kind).toBe('ok');
    const rows = await handle.listVerifiedPharmaciesWithFreshness();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.firstVerifiedAt?.getTime()).toBe(decidedAt.getTime());
    expect(rows[0]?.lastCountingSyncAt).toBeNull();
    await db.dataAccess.recordSync(a.scope, sync(a.pharmacyId, false));
    expect((await handle.listVerifiedPharmaciesWithFreshness())[0]?.lastCountingSyncAt).toBeNull(); // non-counting
    await db.dataAccess.recordSync(a.scope, sync(a.pharmacyId, true));
    expect((await handle.listVerifiedPharmaciesWithFreshness())[0]?.lastCountingSyncAt).not.toBeNull();
  });
});
