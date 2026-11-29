import type { Account } from '@/data/db/entities';
import type { AccountRepository, SecurityCodeRepository } from '@/data/db/ports';
import type { RateLimiter } from '@/interface/http/rate-limiter';
import { addHours, addMinutes, type Clock } from '@/shared/clock';
import type { AppConfig } from '@/shared/config';
import { AppError, rateLimited, unauthenticated } from '@/shared/errors';
import type { IdGenerator } from '@/shared/ids';
import type { PasswordHasher } from './password';
import type { SecurityCodes } from './security-codes';
import { BAD_CODE_MESSAGE } from './security-codes';
import type { SessionTokens } from './session';

/**
 * Account flows (plan T058): sign-up (replacing an unconfirmed account with the same email), email
 * confirmation, resend, login with lockout, password reset. Implements data-model.md Account.email,
 * Account.passwordHash, Account.confirmedAt, Account.expiresAt (24-hour unconfirmed lifetime, FR-001a),
 * Account.sessionVersion (incremented on reset), Account.failedLoginCount and Account.lockedUntil
 * (lock after the configured failures). Task-specific: reset requests always answer the same way, and
 * sign-up always creates a `staff` account (FR-008); administrators exist only through the seed.
 */
export const LOGIN_FAILED_MESSAGE = 'The email or password is not correct.';

export interface Deps {
  accounts: AccountRepository;
  codes: SecurityCodeRepository;
  securityCodes: SecurityCodes;
  hasher: PasswordHasher;
  tokens: SessionTokens;
  limiter: RateLimiter;
  clock: Clock;
  ids: IdGenerator;
  config: AppConfig;
}

export class AccountService {
  private dummyHash: Promise<string> | null = null;

  constructor(private readonly d: Deps) {}

  private limit(kind: keyof AppConfig['rateLimit'], email: string, ip: string): void {
    const { rateLimit } = this.d.config;
    const n = rateLimit[kind];
    this.d.limiter.hit(`${kind}:email:${email}`, n, rateLimit.windowSeconds);
    this.d.limiter.hit(`${kind}:ip:${ip}`, n * 5, rateLimit.windowSeconds);
  }

  private emailNotSent(): AppError {
    return new AppError('email_not_sent', 'We could not send the email right now. Please request a new code in a few minutes.');
  }

  async signup(input: { email: string; password: string; ip: string }): Promise<{ status: 'code_sent' }> {
    this.limit('signup', input.email, input.ip);
    const now = this.d.clock.now();
    const existing = await this.d.accounts.findByEmail(input.email);
    if (existing) {
      if (existing.confirmedAt !== null) throw new AppError('email_taken', 'An account with this email already exists. Log in or reset your password.');
      // Unconfirmed: replace it (old password and codes stop working).
      await this.d.securityCodes.discardAllFor(existing.id, ['confirm_email', 'reset_password']);
      await this.d.codes.removeForAccount(existing.id);
      await this.d.accounts.remove(existing.id);
    }
    const account: Account = {
      id: this.d.ids.next('acc'),
      email: input.email,
      passwordHash: await this.d.hasher.hash(input.password),
      role: 'staff',
      confirmedAt: null,
      expiresAt: addHours(now, this.d.config.unconfirmedTtlHours),
      sessionVersion: 1,
      failedLoginCount: 0,
      lockedUntil: null,
      pharmacyId: null,
      createdAt: now,
    };
    await this.d.accounts.create(account);
    const { delivered } = await this.d.securityCodes.issueAndSend(account, 'confirm_email');
    if (!delivered) throw this.emailNotSent();
    return { status: 'code_sent' };
  }

  async confirmEmail(input: { email: string; code: string; ip: string }): Promise<void> {
    this.limit('codeGuess', input.email, input.ip);
    const account = await this.d.accounts.findByEmail(input.email);
    if (!account) throw new AppError('bad_code', BAD_CODE_MESSAGE);
    await this.d.securityCodes.verifyAndConsume(account, 'confirm_email', input.code);
    await this.d.accounts.update(account.id, { confirmedAt: this.d.clock.now(), expiresAt: null });
  }

  /** Unknown emails get the same quiet success; a delivery failure for a real account is reported (FR-028). */
  async resendCode(input: { email: string; purpose: 'confirm_email' | 'reset_password'; ip: string }): Promise<void> {
    this.limit('codeRequest', input.email, input.ip);
    const account = await this.d.accounts.findByEmail(input.email);
    if (!account) return;
    const eligible = input.purpose === 'confirm_email' ? account.confirmedAt === null : account.confirmedAt !== null;
    if (!eligible) return;
    const { delivered } = await this.d.securityCodes.issueAndSend(account, input.purpose);
    if (!delivered) throw this.emailNotSent();
  }

  async login(input: { email: string; password: string; ip: string }): Promise<{ account: Account; token: string; maxAgeSeconds: number }> {
    this.limit('login', input.email, input.ip);
    const now = this.d.clock.now();
    const account = await this.d.accounts.findByEmail(input.email);
    if (account?.lockedUntil && account.lockedUntil.getTime() > now.getTime()) {
      throw rateLimited(Math.ceil((account.lockedUntil.getTime() - now.getTime()) / 1000));
    }
    // Equal work for known and unknown emails (FR-003).
    const hash = account?.passwordHash ?? (await this.getDummyHash());
    const passwordOk = await this.d.hasher.verify(input.password, hash);
    if (!account || !passwordOk || account.confirmedAt === null) {
      if (account && !passwordOk && account.confirmedAt !== null) {
        const failures = account.failedLoginCount + 1;
        const lock = failures >= this.d.config.maxLoginFailures;
        await this.d.accounts.update(account.id, {
          failedLoginCount: lock ? 0 : failures,
          lockedUntil: lock ? addMinutes(now, this.d.config.lockMinutes) : account.lockedUntil,
        });
      }
      throw unauthenticated(LOGIN_FAILED_MESSAGE);
    }
    await this.d.accounts.update(account.id, { failedLoginCount: 0, lockedUntil: null });
    const token = await this.d.tokens.sign({ accountId: account.id, role: account.role, sessionVersion: account.sessionVersion }, now);
    return { account, token, maxAgeSeconds: this.d.tokens.maxAgeSeconds };
  }

  /** Always resolves the same way, whether or not the email is known. */
  async requestPasswordReset(input: { email: string; ip: string }): Promise<void> {
    this.limit('codeRequest', input.email, input.ip);
    const account = await this.d.accounts.findByEmail(input.email);
    if (!account || account.confirmedAt === null) return;
    // Delivery problems are queued and retried; the response must not reveal whether the account exists.
    await this.d.securityCodes.issueAndSend(account, 'reset_password');
  }

  async confirmPasswordReset(input: { email: string; code: string; newPassword: string; ip: string }): Promise<void> {
    this.limit('codeGuess', input.email, input.ip);
    const account = await this.d.accounts.findByEmail(input.email);
    if (!account || account.confirmedAt === null) throw new AppError('bad_code', BAD_CODE_MESSAGE);
    await this.d.securityCodes.verifyAndConsume(account, 'reset_password', input.code);
    await this.d.accounts.update(account.id, {
      passwordHash: await this.d.hasher.hash(input.newPassword),
      sessionVersion: account.sessionVersion + 1,
      failedLoginCount: 0,
      lockedUntil: null,
    });
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.d.hasher.hash('dummy-Password-1!');
    return this.dummyHash;
  }
}
