import { beforeEach, describe, expect, it } from 'vitest';
import { UNKNOWN_LICENSE } from '../helpers/fixtures';
import { registerNewPharmacy, seededPending, seededPharmacyByStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

describe('verification service', () => {
  it('two administrators deciding the same request at once: exactly one wins (FR-029)', async () => {
    const pending = await seededPending(c);
    const results = await Promise.allSettled([
      c.verification.decide('adm_1', pending.id, { decision: 'approve' }),
      c.verification.decide('adm_2', pending.id, { decision: 'reject', reason: 'Rejected by the second admin.' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ code: 'conflict' });
    const req = await c.db.unscoped.forActor('admin:t').getRequest(pending.id);
    expect(req?.version).toBe(2);
    const ph = await c.db.unscoped.forActor('admin:t').getPharmacy(pending.pharmacyId);
    expect(['verified', 'rejected']).toContain(ph?.verificationStatus);
    expect(ph?.verificationStatus).toBe(req?.status === 'approved' ? 'verified' : 'rejected');
  });

  it('approving verifies the pharmacy and copies the claimed accessibility answer into the reviewed value', async () => {
    const { requestId, pharmacyId } = await registerNewPharmacy(c, { accessibility: 'no' });
    await c.verification.decide('adm_1', requestId, { decision: 'approve' });
    const ph = await c.db.unscoped.forActor('admin:t').getPharmacy(pharmacyId);
    expect(ph).toMatchObject({ verificationStatus: 'verified', accessibilityClaimed: 'no', accessibilityReviewed: 'no' });
    expect(ph?.verifiedAt).not.toBeNull();
  });

  it('before approval the reviewed accessibility value stays empty (consumers see nothing)', async () => {
    const { pharmacyId } = await registerNewPharmacy(c, { accessibility: 'yes' });
    const ph = await c.db.unscoped.forActor('admin:t').getPharmacy(pharmacyId);
    expect(ph?.accessibilityReviewed).toBeNull();
  });

  it('records the override reason and still lets the administrator decide when the registry is unavailable', async () => {
    const { requestId, pharmacyId } = await registerNewPharmacy(c);
    c.faults.set('license-check', 'unavailable');
    const details = await c.verification.open('adm_1', requestId);
    expect(details.registryResult).toBe('unavailable');
    expect(details.overrideRequired).toBe(true);
    await c.verification.decide('adm_1', requestId, { decision: 'approve', overrideReason: 'Checked the paper license by hand.' });
    const req = await c.db.unscoped.forActor('admin:t').getRequest(requestId);
    expect(req).toMatchObject({ status: 'approved', overrideReason: 'Checked the paper license by hand.', registryResult: 'unavailable' });
    expect((await c.db.unscoped.forActor('admin:t').getPharmacy(pharmacyId))?.verificationStatus).toBe('verified');
  });

  it('a hanging registry is cut off by the timeout and reported as unavailable', async () => {
    const { requestId } = await registerNewPharmacy(c, { license: UNKNOWN_LICENSE });
    c.faults.set('license-check', 'slow');
    expect((await c.verification.open('adm_1', requestId)).registryResult).toBe('unavailable');
  });

  it('revocation records the revoking administrator, time and reason on the verifying request, and notes the rejection', async () => {
    const ph = await seededPharmacyByStaff(c, 'verifiedStaff');
    await c.verification.revoke('adm_9', ph.id, 'License revoked by the board.');
    const reqs = await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(ph.id);
    const verifying = reqs.find((r) => r.revokeReason);
    expect(verifying).toMatchObject({ revokedBy: 'admin:adm_9', revokeReason: 'License revoked by the board.' });
    expect(verifying?.revokedAt).not.toBeNull();
    const after = await c.db.unscoped.forActor('admin:t').getPharmacy(ph.id);
    expect(after).toMatchObject({ verificationStatus: 'rejected', latestRejectionReason: 'License revoked by the board.' });
  });

  it('every administrator access writes an audit entry with the admin actor', async () => {
    const pending = await seededPending(c);
    await c.verification.open('adm_5', pending.id);
    await c.verification.decide('adm_5', pending.id, { decision: 'approve' });
    const audit = (await c.db.audit.list()).filter((e) => e.actor === 'admin:adm_5');
    expect(audit.map((e) => e.action)).toEqual(expect.arrayContaining(['get_request', 'set_registry_result', 'approve_request']));
  });

  it('history of earlier requests stays available to administrators (FR-022)', async () => {
    const ph = await seededPharmacyByStaff(c, 'rejectedStaff');
    const reqs = await c.db.unscoped.forActor('admin:t').listRequestsForPharmacy(ph.id);
    expect(reqs).toHaveLength(1);
    const details = await c.verification.open('adm_1', reqs[0]!.id);
    expect(details.status).toBe('rejected');
    expect(details.reason).toMatch(/could not be confirmed/);
  });
});
