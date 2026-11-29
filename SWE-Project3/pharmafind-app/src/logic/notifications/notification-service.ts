import type { CodePurpose, Notification, NotificationType } from '@/data/db/entities';
import type { AccountRepository, NotificationOutbox, SecurityCodeRepository } from '@/data/db/ports';
import type { EmailAdapter } from '@/data/adapters/email/port';
import type { AppConfig } from '@/shared/config';
import type { Clock } from '@/shared/clock';
import { addMinutes } from '@/shared/clock';
import type { IdGenerator } from '@/shared/ids';
import type { Logger } from '@/shared/logger';
import { callAdapter } from '@/shared/timeout';

/**
 * Notifications (L3): compose and send emails through the Email adapter, queue on failure, retry
 * (plan T040, T084). Implements data-model.md Notification.type, Notification.status,
 * Notification.relatedRequestId, Notification.relatedCodeId, Notification.subject and Notification.body:
 *  - a security code appears only in `security_code` mail and no mail ever contains a password;
 *  - a `security_code` body is replaced by a placeholder once sent or when its code is used, expired,
 *    invalidated or replaced (the only other copy of a code besides the hash, data-model.md
 *    SecurityCode.codeHash);
 *  - every type is queued and retried about every 5 minutes (constitution Principle IV).
 */
export const CODE_PLACEHOLDER = '[code removed]';

export interface NotificationDeps {
  outbox: NotificationOutbox;
  email: EmailAdapter;
  accounts: AccountRepository;
  codes: SecurityCodeRepository;
  clock: Clock;
  ids: IdGenerator;
  config: AppConfig;
  logger: Logger;
}

export class NotificationService {
  constructor(private readonly d: NotificationDeps) {}

  /** Sends a security-code email. Returns whether it was delivered at once; on failure it stays queued. */
  async queueSecurityCode(input: {
    accountId: string;
    email: string;
    code: string;
    codeId: string;
    purpose: CodePurpose;
  }): Promise<{ delivered: boolean; notificationId: string }> {
    const subject = input.purpose === 'confirm_email' ? 'Your Pharmafind confirmation code' : 'Your Pharmafind password reset code';
    const intro = input.purpose === 'confirm_email' ? 'Use this code to confirm your email address' : 'Use this code to reset your password';
    const body = `${intro}: ${input.code}\nThe code is valid for ${this.d.config.codeTtlMinutes} minutes. If you did not ask for it, ignore this email.`;
    return this.enqueueAndSend({ recipientAccountId: input.accountId, type: 'security_code', subject, body, relatedRequestId: null, relatedCodeId: input.codeId }, input.email);
  }

  /** Rejection, revocation and accessibility-rejection emails (FR-020a, FR-021b). Failures stay queued. */
  async queueDecisionEmail(input: {
    accountId: string;
    type: Exclude<NotificationType, 'security_code'>;
    pharmacyName: string;
    reason: string;
    requestId: string;
  }): Promise<{ delivered: boolean }> {
    const account = await this.d.accounts.findById(input.accountId);
    if (!account) return { delivered: false };
    const subjects: Record<typeof input.type, string> = {
      rejection: 'Your pharmacy registration was not approved',
      revocation: 'Your pharmacy verification was revoked',
      accessibility_rejection: 'Your accessibility change was not approved',
    };
    const lines: Record<typeof input.type, string> = {
      rejection: `The registration of ${input.pharmacyName} was not approved.`,
      revocation: `The verification of ${input.pharmacyName} was revoked and it is no longer shown to consumers.`,
      accessibility_rejection: `The wheelchair-accessibility change for ${input.pharmacyName} was not approved. The previous reviewed value stays in place.`,
    };
    const body = `${lines[input.type]}\nReason: ${input.reason}\nYou can see this in your pharmacy portal${input.type === 'accessibility_rejection' ? '' : ' and resubmit with corrections'}.`;
    const r = await this.enqueueAndSend(
      { recipientAccountId: input.accountId, type: input.type, subject: subjects[input.type], body, relatedRequestId: input.requestId, relatedCodeId: null },
      account.email,
    );
    return { delivered: r.delivered };
  }

  /** Retry job body (plan T085): resend pending notifications that are due. */
  async retryPending(): Promise<{ sent: number; skipped: number; stillPending: number }> {
    const now = this.d.clock.now();
    let sent = 0;
    let skipped = 0;
    let stillPending = 0;
    for (const n of await this.d.outbox.listPendingDue(now)) {
      if (n.type === 'security_code' && !(await this.codeStillValid(n, now))) {
        await this.d.outbox.update(n.id, { status: 'failed', body: CODE_PLACEHOLDER, nextAttemptAt: null });
        skipped++;
        continue;
      }
      const account = await this.d.accounts.findById(n.recipientAccountId);
      if (!account) {
        await this.d.outbox.update(n.id, { status: 'failed', body: CODE_PLACEHOLDER, nextAttemptAt: null });
        skipped++;
        continue;
      }
      const delivered = await this.send(n, account.email);
      if (delivered) sent++;
      else stillPending++;
    }
    return { sent, skipped, stillPending };
  }

  /**
   * Drops queued security-code emails for codes that were used, expired or replaced, clearing the stored
   * body so no copy of the code remains (data-model.md Notification.body, SecurityCode.codeHash).
   */
  async discardPendingForCodes(codeIds: string[]): Promise<number> {
    if (codeIds.length === 0) return 0;
    let n = 0;
    for (const note of await this.d.outbox.list()) {
      if (note.type === 'security_code' && note.status === 'pending' && note.relatedCodeId && codeIds.includes(note.relatedCodeId)) {
        await this.d.outbox.update(note.id, { status: 'failed', body: CODE_PLACEHOLDER, nextAttemptAt: null });
        n++;
      }
    }
    return n;
  }

  // ---------- internals ----------

  private async enqueueAndSend(
    base: Pick<Notification, 'recipientAccountId' | 'type' | 'subject' | 'body' | 'relatedRequestId' | 'relatedCodeId'>,
    toEmail: string,
  ): Promise<{ delivered: boolean; notificationId: string }> {
    const now = this.d.clock.now();
    const n: Notification = {
      id: this.d.ids.next('ntf'),
      ...base,
      status: 'pending',
      retryCount: 0,
      nextAttemptAt: now,
      createdAt: now,
      sentAt: null,
    };
    await this.d.outbox.add(n);
    const delivered = await this.send(n, toEmail);
    return { delivered, notificationId: n.id };
  }

  private async send(n: Notification, toEmail: string): Promise<boolean> {
    const result = await callAdapter(
      'email',
      'sendEmail',
      () => this.d.email.sendEmail({ to: toEmail, subject: n.subject, body: n.body, kind: n.type }),
      this.d.config.adapterTimeoutMs,
      this.d.logger,
    );
    const now = this.d.clock.now();
    if (result.kind === 'ok') {
      await this.d.outbox.update(n.id, {
        status: 'sent',
        sentAt: now,
        nextAttemptAt: null,
        body: n.type === 'security_code' ? CODE_PLACEHOLDER : n.body,
      });
      return true;
    }
    await this.d.outbox.update(n.id, {
      status: 'pending',
      retryCount: n.retryCount + 1,
      nextAttemptAt: addMinutes(now, this.d.config.emailRetryMinutes),
    });
    return false;
  }

  private async codeStillValid(n: Notification, now: Date): Promise<boolean> {
    if (!n.relatedCodeId) return false;
    const code = await this.d.codes.findById(n.relatedCodeId);
    if (!code) return false;
    if (code.usedAt !== null || code.invalidatedAt !== null) return false;
    if (code.failedAttempts >= this.d.config.maxCodeAttempts) return false;
    return code.expiresAt.getTime() > now.getTime();
  }
}
