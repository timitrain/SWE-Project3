import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { Account, CodePurpose, SecurityCode } from '@/data/db/entities';
import type { SecurityCodeRepository } from '@/data/db/ports';
import type { NotificationService } from '@/logic/notifications/notification-service';
import { addMinutes, type Clock } from '@/shared/clock';
import type { AppConfig } from '@/shared/config';
import { AppError } from '@/shared/errors';
import type { IdGenerator } from '@/shared/ids';

/**
 * Security codes (plan T057): six digits from crypto.randomInt, stored only as a keyed HMAC
 * (data-model.md SecurityCode.codeHash), valid for the configured lifetime (SecurityCode.expiresAt),
 * single use (SecurityCode.usedAt), older codes invalidated when a new one is issued
 * (SecurityCode.invalidatedAt) and burned after the configured number of wrong guesses
 * (SecurityCode.failedAttempts). Purpose per data-model.md SecurityCode.purpose.
 */
export const BAD_CODE_MESSAGE = 'That code is wrong, has expired or was already used. Request a new code.';

export class SecurityCodes {
  constructor(
    private readonly codes: SecurityCodeRepository,
    private readonly notifications: NotificationService,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly config: AppConfig,
  ) {}

  private hash(accountId: string, purpose: CodePurpose, plain: string): string {
    return createHmac('sha256', this.config.codePepper).update(`${accountId}:${purpose}:${plain}`).digest('hex');
  }

  /** Issues a new code (invalidating earlier ones) and emails it. Returns whether the email was delivered. */
  async issueAndSend(account: Account, purpose: CodePurpose): Promise<{ delivered: boolean }> {
    const now = this.clock.now();
    const previous = await this.codes.latestActive(account.id, purpose);
    await this.codes.invalidateActive(account.id, purpose, now);
    if (previous) await this.notifications.discardPendingForCodes([previous.id]);
    const plain = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const record: SecurityCode = {
      id: this.ids.next('code'),
      accountId: account.id,
      purpose,
      codeHash: this.hash(account.id, purpose, plain),
      expiresAt: addMinutes(now, this.config.codeTtlMinutes),
      usedAt: null,
      invalidatedAt: null,
      failedAttempts: 0,
      createdAt: now,
    };
    await this.codes.create(record);
    const sent = await this.notifications.queueSecurityCode({ accountId: account.id, email: account.email, code: plain, codeId: record.id, purpose });
    return { delivered: sent.delivered };
  }

  /** Checks a submitted code and consumes it. Throws `bad_code` for wrong, expired, used or burned codes. */
  async verifyAndConsume(account: Account, purpose: CodePurpose, plain: string): Promise<void> {
    const now = this.clock.now();
    const active = await this.codes.latestActive(account.id, purpose);
    if (!active) throw new AppError('bad_code', BAD_CODE_MESSAGE);
    if (active.expiresAt.getTime() <= now.getTime() || active.failedAttempts >= this.config.maxCodeAttempts) {
      await this.codes.update(active.id, { invalidatedAt: now });
      await this.notifications.discardPendingForCodes([active.id]);
      throw new AppError('bad_code', BAD_CODE_MESSAGE);
    }
    const expected = Buffer.from(active.codeHash, 'hex');
    const actual = Buffer.from(this.hash(account.id, purpose, plain), 'hex');
    const match = expected.length === actual.length && timingSafeEqual(expected, actual);
    if (!match) {
      const attempts = active.failedAttempts + 1;
      const burned = attempts >= this.config.maxCodeAttempts;
      await this.codes.update(active.id, { failedAttempts: attempts, ...(burned ? { invalidatedAt: now } : {}) });
      if (burned) await this.notifications.discardPendingForCodes([active.id]);
      throw new AppError('bad_code', BAD_CODE_MESSAGE);
    }
    await this.codes.update(active.id, { usedAt: now });
    await this.notifications.discardPendingForCodes([active.id]);
  }

  /** Invalidates everything for an account (used when an unconfirmed account is replaced or deleted). */
  async discardAllFor(accountId: string, purposes: CodePurpose[]): Promise<void> {
    const now = this.clock.now();
    for (const p of purposes) {
      const active = await this.codes.latestActive(accountId, p);
      await this.codes.invalidateActive(accountId, p, now);
      if (active) await this.notifications.discardPendingForCodes([active.id]);
    }
  }
}
