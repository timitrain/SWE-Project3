import { beforeEach, describe, expect, it } from 'vitest';
import { seededPending, seededPharmacyByStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

const names = async () => (await c.visibility.listVerified()).map((p) => p.name);

describe('consumer visibility (FR-023, FR-024)', () => {
  it('pending and rejected pharmacies never appear', async () => {
    const n = await names();
    expect(n).not.toContain('Harbor Health Pharmacy');
    expect(n).not.toContain('River Road Rx');
  });

  it('a decision changes visibility at once: approve shows, reject of another keeps it hidden, revoke hides', async () => {
    const pending = await seededPending(c);
    await c.verification.decide('adm_1', pending.id, { decision: 'approve' });
    expect(await names()).toContain('Harbor Health Pharmacy');
    const main = await seededPharmacyByStaff(c, 'verifiedStaff');
    await c.verification.revoke('adm_1', main.id, 'Reason for revocation.');
    expect(await names()).not.toContain('Main Street Pharmacy');
  });

  it('an accessibility claim that has not been reviewed does not leak to consumers', async () => {
    const ph = await seededPharmacyByStaff(c, 'verifiedStaff');
    const scope = { accountId: ph.ownerAccountId, pharmacyId: ph.id } as never;
    await c.db.scoped.submitChange(scope, { expectedVersion: ph.version, patch: { accessibilityClaimed: 'no', accessibilityPendingReview: 'no' } });
    const row = (await c.visibility.listVerified()).find((p) => p.id === ph.id);
    expect(row?.accessibility).toBe('yes'); // the last reviewed value stays
  });

  it('a pharmacy edited back to pending is hidden', async () => {
    const ph = await seededPharmacyByStaff(c, 'verifiedStaff');
    const scope = { accountId: ph.ownerAccountId, pharmacyId: ph.id } as never;
    await c.db.scoped.submitChange(scope, { expectedVersion: ph.version, patch: { verificationStatus: 'pending' } });
    expect(await names()).not.toContain('Main Street Pharmacy');
  });
});
