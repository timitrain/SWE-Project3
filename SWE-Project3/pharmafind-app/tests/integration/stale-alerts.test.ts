import { beforeEach, describe, expect, it } from 'vitest';
import type { VerificationRequest } from '@/data/db/entities';
import { scopeOfStaff, seededPharmacyByStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

const V1 = 'verified.staff@pharmafind.demo';
const V2 = 'verified2.staff@pharmafind.demo';
const staleMail = (to?: string) => c.email.mailbox().filter((m) => m.kind === 'stale_alert' && (!to || m.to === to));
const check = async () => (await c.scheduler.runJob('check-stale-data')).summary;

describe('stale-data alerts (US5, FR-022 to FR-025)', () => {
  it('scenario 1: a verified pharmacy whose data is more than 24 hours old gets exactly one email to its own owner', async () => {
    // verifiedStaff2 was seeded 30 hours stale with no alert yet
    expect(await check()).toMatchObject({ created: 1, queued: 1 });
    const mail = staleMail();
    expect(mail).toHaveLength(1);
    expect(mail[0]?.to).toBe(V2);
    expect(mail[0]?.subject).toMatch(/out of date/);
    expect(mail[0]?.body).toMatch(/out of date/);
    expect(mail[0]?.body).toContain('Oak Avenue Drugs');
    const last = await c.db.dataAccess.latestCountingSync(await scopeOfStaff(c, 'verifiedStaff2'));
    expect(mail[0]?.body).toContain(last!.at.toISOString());
    expect(mail[0]?.body).not.toMatch(/dose|dosage|take |medical advice/i);
  });

  it('scenario 2: later checks while still stale send nothing, also for overlapping checks', async () => {
    await check();
    await check();
    await Promise.all([check(), check(), check()]);
    expect(staleMail()).toHaveLength(1);
  });

  it('exactly 24 hours is not stale; just over is', async () => {
    c.clock.advanceMinutes(22 * 60); // verifiedStaff was updated 2 hours before the start: 24 hours exactly
    await check();
    expect(staleMail(V1)).toHaveLength(0);
    c.clock.advanceMinutes(1);
    await check();
    expect(staleMail(V1)).toHaveLength(1);
  });

  it('scenario 3: after an update that counts, a new stale period produces a new alert', async () => {
    c.clock.advanceMinutes(25 * 60);
    await check();
    expect(staleMail(V1)).toHaveLength(1);
    await c.listings.save(await scopeOfStaff(c, 'verifiedStaff'), 'PF-000103', { stock: '1', price: '1.00' });
    await check();
    expect(staleMail(V1)).toHaveLength(1); // fresh again
    c.clock.advanceMinutes(25 * 60);
    await check();
    expect(staleMail(V1)).toHaveLength(2);
  });

  it('scenario 4: email unavailable keeps the alert pending, retried every 5 minutes, delivered exactly once', async () => {
    c.faults.set('email', 'unavailable');
    await check();
    expect(staleMail()).toHaveLength(0);
    const n = (await c.db.outbox.list()).find((x) => x.type === 'stale_alert')!;
    expect(n.status).toBe('pending');
    c.clock.advanceMinutes(6);
    expect((await c.scheduler.runJob('retry-emails')).summary).toMatchObject({ stillPending: 1 });
    c.faults.set('email', 'none');
    c.clock.advanceMinutes(6);
    await c.scheduler.runJob('retry-emails');
    expect(staleMail()).toHaveLength(1);
    c.clock.advanceMinutes(6);
    await c.scheduler.runJob('retry-emails');
    await check();
    expect(staleMail()).toHaveLength(1);
    const after = (await c.db.outbox.list()).find((x) => x.type === 'stale_alert')!;
    expect(after.status).toBe('sent');
    expect(after.retryCount).toBeGreaterThanOrEqual(2);
  });

  it('scenario 5: an update that counts cancels the pending alert and its queued email', async () => {
    c.faults.set('email', 'unavailable');
    await check();
    await c.listings.save(await scopeOfStaff(c, 'verifiedStaff2'), 'PF-000103', { stock: '1', price: '1.00' });
    const n = (await c.db.outbox.list()).find((x) => x.type === 'stale_alert')!;
    expect(n.status).toBe('cancelled');
    c.faults.set('email', 'none');
    c.clock.advanceMinutes(6);
    await c.scheduler.runJob('retry-emails');
    expect(staleMail()).toHaveLength(0);
  });

  it('the send guard cancels a queued alert when the pharmacy stops being verified', async () => {
    c.faults.set('email', 'unavailable');
    await check();
    const pharmacy = await seededPharmacyByStaff(c, 'verifiedStaff2');
    const [req] = (await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(pharmacy.id)).filter((r) => r.status === 'approved');
    const out = await c.db.unscoped.forActor('admin:t').revoke({
      pharmacyId: pharmacy.id, expectedPharmacyVersion: pharmacy.version, requestId: req!.id,
      pharmacyPatch: { verificationStatus: 'rejected', latestRejectionReason: 'x' }, requestPatch: { revokedBy: 'admin:t', revokedAt: c.clock.now(), revokeReason: 'x' },
    });
    expect(out.kind).toBe('ok');
    c.faults.set('email', 'none');
    c.clock.advanceMinutes(6);
    await c.scheduler.runJob('retry-emails');
    expect(staleMail()).toHaveLength(0);
    expect((await c.db.outbox.list()).find((x) => x.type === 'stale_alert')?.status).toBe('cancelled');
  });

  it('scenario 6: pending, rejected and unverified pharmacies get no alert', async () => {
    c.clock.advanceMinutes(100 * 60);
    await check();
    const to = staleMail().map((m) => m.to).sort();
    // the four verified demo pharmacies (feature 003 added two more); the pending and rejected ones get none
    expect(to).toEqual([V1, V2, 'verified3.staff@pharmafind.demo', 'verified4.staff@pharmafind.demo'].sort());
  });

  it('a never-updated pharmacy is measured from its first verification, including through a resubmission', async () => {
    const pharmacy = await seededPharmacyByStaff(c, 'rejectedStaff');
    const scope = await scopeOfStaff(c, 'rejectedStaff');
    const decidedAt = new Date(c.clock.now().getTime() - 25 * 3_600_000);
    const req: VerificationRequest = {
      id: 'req_r', pharmacyId: pharmacy.id, kind: 'resubmission', status: 'pending', submittedAt: decidedAt,
      submission: { name: pharmacy.name, phone: pharmacy.phone, contactEmail: null, address: pharmacy.address, licenseNumber: pharmacy.licenseNumber, accessibility: 'yes' },
      currentReviewedAccessibility: null, requestedAccessibility: null, documentId: null, registryResult: null, decidedBy: null, decidedAt: null,
      reason: null, overrideReason: null, revokedBy: null, revokedAt: null, revokeReason: null, version: 1,
    };
    await c.db.scoped.submitChange(scope, { expectedVersion: pharmacy.version, patch: { verificationStatus: 'pending' }, newRequest: req });
    await c.db.unscoped.forActor('admin:t').decide({ requestId: req.id, expectedRequestVersion: 1, requestPatch: { status: 'approved', decidedAt, decidedBy: 'admin:t' }, pharmacyPatch: { verificationStatus: 'verified', verifiedAt: decidedAt }, auditAction: 'approve' });
    await check();
    expect(staleMail('rejected.staff@pharmafind.demo')).toHaveLength(1);
  });

  it('scenario 7: several stale pharmacies each alert only their own owner about their own pharmacy', async () => {
    c.clock.advanceMinutes(25 * 60);
    await check();
    const mail = staleMail();
    expect(mail).toHaveLength(4);
    expect(mail.find((m) => m.to === 'verified3.staff@pharmafind.demo')?.body).toContain('Birch Lane Pharmacy');
    expect(mail.find((m) => m.to === 'verified4.staff@pharmafind.demo')?.body).toContain('Ridge Road Health');
    expect(mail.find((m) => m.to === V1)?.body).toContain('Main Street Pharmacy');
    expect(mail.find((m) => m.to === V1)?.body).not.toContain('Oak Avenue');
    expect(mail.find((m) => m.to === V2)?.body).toContain('Oak Avenue Drugs');
    expect(mail.find((m) => m.to === V2)?.body).not.toContain('Main Street');
  });

  it('SC-007: with the 15-minute check the alert arrives within 30 minutes of the 24-hour mark', async () => {
    const staleAt = c.clock.now().getTime() + 22 * 3_600_000; // verifiedStaff: 2 hours old now, so 24 hours at +22h
    c.clock.advanceMinutes(21 * 60);
    let arrived: number | null = null;
    for (let step = 0; step < 16 && arrived === null; step++) {
      await c.scheduler.runDue();
      if (staleMail(V1).length > 0) arrived = c.clock.now().getTime();
      else c.clock.advanceMinutes(15);
    }
    expect(arrived).not.toBeNull();
    expect(arrived! - staleAt).toBeLessThanOrEqual(30 * 60_000);
    expect(arrived! - staleAt).toBeGreaterThan(0);
  });

  it('a cancelled alert does not block a new one for the same stale period', async () => {
    await check();
    const scope = await scopeOfStaff(c, 'verifiedStaff2');
    expect(await c.staleAlertService.cancelPending(scope.pharmacyId)).toBe(0); // already sent: nothing pending
    c.faults.set('email', 'unavailable');
    c.clock.advanceMinutes(25 * 60);
    await check(); // verifiedStaff gets a pending alert; verifiedStaff2's period already has a sent alert
    expect(await c.staleAlertService.cancelPending((await scopeOfStaff(c, 'verifiedStaff')).pharmacyId)).toBe(1);
    c.faults.set('email', 'none');
    await check();
    expect(staleMail(V1)).toHaveLength(1);
    expect(staleMail(V2)).toHaveLength(1);
  });
});
