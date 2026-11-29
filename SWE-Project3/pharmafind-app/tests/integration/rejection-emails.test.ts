import { beforeEach, describe, expect, it } from 'vitest';
import { SEED_ACCOUNTS } from '@/data/db/seed';
import { GOOD_PASSWORD } from '../helpers/fixtures';
import { seededPending, seededPharmacyByStaff } from '../helpers/scenarios';
import { createTestContainer, latestCode } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

const mailTo = (email: string) => c.email.mailbox().filter((m) => m.to === email);

describe('decision emails (FR-020a)', () => {
  it('rejection and revocation emails state the reason; approval sends none', async () => {
    const pending = await seededPending(c);
    await c.verification.decide('adm_1', pending.id, { decision: 'approve' });
    expect(mailTo(SEED_ACCOUNTS.pendingStaff)).toHaveLength(0);

    const verified = await seededPharmacyByStaff(c, 'verifiedStaff');
    await c.verification.revoke('adm_1', verified.id, 'License suspended.');
    const revoked = mailTo(SEED_ACCOUNTS.verifiedStaff);
    expect(revoked).toHaveLength(1);
    expect(revoked[0]?.kind).toBe('revocation');
    expect(revoked[0]?.body).toContain('License suspended.');
  });

  it('a rejection email contains the reason', async () => {
    // Make a fresh pending request by rejecting the seeded pending one.
    const pending = await seededPending(c);
    await c.verification.decide('adm_1', pending.id, { decision: 'reject', reason: 'The document is blurry.' });
    const mail = mailTo(SEED_ACCOUNTS.pendingStaff);
    expect(mail).toHaveLength(1);
    expect(mail[0]?.kind).toBe('rejection');
    expect(mail[0]?.body).toContain('The document is blurry.');
  });

  it('with the email service down the decision stands, the portal view shows the reason, and the retry job delivers exactly once after recovery', async () => {
    c.faults.set('email', 'unavailable');
    const pending = await seededPending(c);
    await c.verification.decide('adm_1', pending.id, { decision: 'reject', reason: 'Please send a clearer scan.' });
    expect(mailTo(SEED_ACCOUNTS.pendingStaff)).toHaveLength(0);

    const owner = await c.db.accounts.findByEmail(SEED_ACCOUNTS.pendingStaff);
    const scope = { accountId: owner!.id, pharmacyId: owner!.pharmacyId! } as never;
    const view = await c.ownPharmacy.getOwnView(scope);
    expect(view).toMatchObject({ verificationStatus: 'rejected', latestRejectionReason: 'Please send a clearer scan.' });

    // still down: stays pending
    c.clock.advanceMinutes(6);
    expect(await c.notifications.retryPending()).toMatchObject({ sent: 0, stillPending: 1 });
    c.faults.set('email', 'none');
    c.clock.advanceMinutes(6);
    expect(await c.notifications.retryPending()).toMatchObject({ sent: 1, stillPending: 0 });
    expect(mailTo(SEED_ACCOUNTS.pendingStaff)).toHaveLength(1);
    c.clock.advanceMinutes(6);
    expect(await c.notifications.retryPending()).toMatchObject({ sent: 0 });
    expect(mailTo(SEED_ACCOUNTS.pendingStaff)).toHaveLength(1);
  });

  it('the scheduler job "retry-emails" runs the same retry', async () => {
    c.faults.set('email', 'unavailable');
    const pending = await seededPending(c);
    await c.verification.decide('adm_1', pending.id, { decision: 'reject', reason: 'Try again later.' });
    c.faults.set('email', 'none');
    c.clock.advanceMinutes(6);
    expect(await c.scheduler.runJob('retry-emails')).toMatchObject({ ok: true, summary: { sent: 1 } });
  });
});

describe('queued security-code emails (FR-028, constitution Principle IV)', () => {
  const email = 'queued@example.com';
  const ip = '10.0.0.1';

  async function signupWhileEmailDown() {
    c.faults.set('email', 'unavailable');
    await expect(c.auth.signup({ email, password: GOOD_PASSWORD, ip })).rejects.toMatchObject({ code: 'email_not_sent' });
    c.faults.set('email', 'none');
  }

  it('a delayed code email is delivered by the retry job while its code is valid, and its stored body is cleared afterwards', async () => {
    await signupWhileEmailDown();
    const account = (await c.db.accounts.findByEmail(email))!;
    const [pending] = await c.db.outbox.listForRecipient(account.id);
    expect(pending?.body).toMatch(/\d{6}/); // queued with the code text
    c.clock.advanceMinutes(6);
    expect(await c.notifications.retryPending()).toMatchObject({ sent: 1 });
    const code = latestCode(c, email) as string;
    expect(code).toMatch(/^\d{6}$/);
    await c.auth.confirmEmail({ email, code, ip });
    const [after] = await c.db.outbox.listForRecipient(account.id);
    expect(after).toMatchObject({ status: 'sent' });
    expect(after?.body).not.toMatch(/\d{6}/);
  });

  it('is never sent after the code has expired, and the body is cleared', async () => {
    await signupWhileEmailDown();
    c.clock.advanceMinutes(16);
    expect(await c.notifications.retryPending()).toMatchObject({ sent: 0, skipped: 1 });
    expect(latestCode(c, email)).toBeNull();
    const account = (await c.db.accounts.findByEmail(email))!;
    const [n] = await c.db.outbox.listForRecipient(account.id);
    expect(n).toMatchObject({ status: 'failed' });
    expect(n?.body).not.toMatch(/\d{6}/);
  });

  it('is dropped (and its body cleared) as soon as a newer code replaces it', async () => {
    await signupWhileEmailDown();
    await c.auth.resendCode({ email, purpose: 'confirm_email', ip });
    const account = (await c.db.accounts.findByEmail(email))!;
    const notes = await c.db.outbox.listForRecipient(account.id);
    const failed = notes.filter((n) => n.status === 'failed');
    expect(failed).toHaveLength(1);
    expect(failed[0]?.body).not.toMatch(/\d{6}/);
    c.clock.advanceMinutes(6);
    expect((await c.notifications.retryPending()).sent).toBe(0);
  });
});
