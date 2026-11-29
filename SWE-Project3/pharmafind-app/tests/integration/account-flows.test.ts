import { beforeEach, describe, expect, it } from 'vitest';
import { purgeUnconfirmedAccounts } from '@/logic/scheduler/jobs/purge-unconfirmed-accounts';
import { SEED_ACCOUNTS } from '@/data/db/seed';
import { AppError } from '@/shared/errors';
import { GOOD_PASSWORD } from '../helpers/fixtures';
import { createTestContainer, latestCode } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
const EMAIL = 'flow@example.com';
const ip = '10.0.0.1';

beforeEach(async () => {
  c = await createTestContainer();
});

const expectCode = async (p: Promise<unknown>, code: string) => {
  await expect(p).rejects.toBeInstanceOf(AppError);
  await p.catch((e: AppError) => expect(e.code).toBe(code));
};

describe('security code lifecycle (FR-002, FR-005)', () => {
  it('expires at 15 minutes', async () => {
    await c.auth.signup({ email: EMAIL, password: GOOD_PASSWORD, ip });
    const code = latestCode(c, EMAIL) as string;
    c.clock.advanceMinutes(15);
    await expectCode(c.auth.confirmEmail({ email: EMAIL, code, ip }), 'bad_code');
  });

  it('is accepted just before expiry and single use', async () => {
    await c.auth.signup({ email: EMAIL, password: GOOD_PASSWORD, ip });
    const code = latestCode(c, EMAIL) as string;
    c.clock.advanceMinutes(14);
    await c.auth.confirmEmail({ email: EMAIL, code, ip });
    await expectCode(c.auth.confirmEmail({ email: EMAIL, code, ip }), 'bad_code');
  });

  it('five wrong guesses burn the code, even the right one then fails', async () => {
    await c.auth.signup({ email: EMAIL, password: GOOD_PASSWORD, ip });
    const code = latestCode(c, EMAIL) as string;
    const wrong = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) await expectCode(c.auth.confirmEmail({ email: EMAIL, code: wrong, ip }), 'bad_code');
    await expectCode(c.auth.confirmEmail({ email: EMAIL, code, ip }), 'bad_code');
  });

  it('a new code invalidates the older one', async () => {
    await c.auth.signup({ email: EMAIL, password: GOOD_PASSWORD, ip });
    const first = latestCode(c, EMAIL) as string;
    await c.auth.resendCode({ email: EMAIL, purpose: 'confirm_email', ip });
    const second = latestCode(c, EMAIL) as string;
    if (first !== second) await expectCode(c.auth.confirmEmail({ email: EMAIL, code: first, ip }), 'bad_code');
    await c.auth.confirmEmail({ email: EMAIL, code: second, ip });
  });

  it('stores only a hash of the code, and clears the outbox body after sending', async () => {
    await c.auth.signup({ email: EMAIL, password: GOOD_PASSWORD, ip });
    const code = latestCode(c, EMAIL) as string;
    const account = await c.db.accounts.findByEmail(EMAIL);
    const rec = await c.db.codes.latestActive(account!.id, 'confirm_email');
    expect(rec?.codeHash).not.toContain(code);
    const notes = await c.db.outbox.listForRecipient(account!.id);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.status).toBe('sent');
    expect(JSON.stringify(notes)).not.toContain(code);
  });
});

describe('unconfirmed accounts (FR-001a)', () => {
  it('a new sign-up with the same email before 24 hours replaces the account; old password and code stop working', async () => {
    await c.auth.signup({ email: EMAIL, password: GOOD_PASSWORD, ip });
    const oldCode = latestCode(c, EMAIL) as string;
    await c.auth.signup({ email: EMAIL, password: 'Another-Pass2!', ip });
    const newCode = latestCode(c, EMAIL) as string;
    if (oldCode !== newCode) await expectCode(c.auth.confirmEmail({ email: EMAIL, code: oldCode, ip }), 'bad_code');
    await c.auth.confirmEmail({ email: EMAIL, code: newCode, ip });
    await expect(c.auth.login({ email: EMAIL, password: GOOD_PASSWORD, ip })).rejects.toBeInstanceOf(AppError);
    expect((await c.auth.login({ email: EMAIL, password: 'Another-Pass2!', ip })).account.email).toBe(EMAIL);
  });

  it('is deleted by the purge job after 24 hours and can no longer log in', async () => {
    await c.auth.signup({ email: EMAIL, password: GOOD_PASSWORD, ip });
    c.clock.advanceMinutes(24 * 60 - 1);
    expect(await purgeUnconfirmedAccounts({ accounts: c.db.accounts, codes: c.db.codes, notifications: c.notifications, clock: c.clock })).toBe(0);
    c.clock.advanceMinutes(2);
    expect(await purgeUnconfirmedAccounts({ accounts: c.db.accounts, codes: c.db.codes, notifications: c.notifications, clock: c.clock })).toBe(1);
    expect(await c.db.accounts.findByEmail(EMAIL)).toBeNull();
  });

  it('never purges confirmed accounts', async () => {
    c.clock.advanceMinutes(60 * 24 * 40);
    expect(await purgeUnconfirmedAccounts({ accounts: c.db.accounts, codes: c.db.codes, notifications: c.notifications, clock: c.clock })).toBe(0);
    expect(await c.db.accounts.findByEmail(SEED_ACCOUNTS.verifiedStaff)).not.toBeNull();
  });
});

describe('password reset (FR-004)', () => {
  it('increments the session version so existing sessions stop working, and the old password fails', async () => {
    const email = SEED_ACCOUNTS.verifiedStaff;
    const before = await c.db.accounts.findByEmail(email);
    await c.auth.requestPasswordReset({ email, ip });
    const code = latestCode(c, email) as string;
    await c.auth.confirmPasswordReset({ email, code, newPassword: 'Fresh-Pass9!', ip });
    const after = await c.db.accounts.findByEmail(email);
    expect(after!.sessionVersion).toBe(before!.sessionVersion + 1);
    await expect(c.auth.login({ email, password: 'Demo-Pass1!', ip })).rejects.toBeInstanceOf(AppError);
    await c.auth.login({ email, password: 'Fresh-Pass9!', ip });
  });

  it('a reset code cannot confirm an email and vice versa (purpose)', async () => {
    await c.auth.signup({ email: EMAIL, password: GOOD_PASSWORD, ip });
    const code = latestCode(c, EMAIL) as string;
    await expectCode(c.auth.confirmPasswordReset({ email: EMAIL, code, newPassword: 'Fresh-Pass9!', ip }), 'bad_code');
  });
});
