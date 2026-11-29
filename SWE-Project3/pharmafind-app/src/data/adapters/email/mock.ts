import type { Clock } from '@/shared/clock';
import type { IdGenerator } from '@/shared/ids';
import { ok, unavailable, type AdapterResult } from '@/shared/result';
import type { FaultInjector } from '../fault-injection';
import type { EmailAdapter, EmailMessage } from './port';

export interface SentEmail extends EmailMessage {
  messageId: string;
  sentAt: Date;
}

/**
 * Mock Email adapter (plan T030): appends messages to an in-memory outbox that the demo mailbox shows;
 * fault modes make `sendEmail` fail or hang. Demo only: messages (including security codes) are readable
 * through /api/demo/mailbox when DEMO_MODE=true.
 */
export class MockEmailAdapter implements EmailAdapter {
  private readonly sent: SentEmail[] = [];

  constructor(
    private readonly faults: FaultInjector,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async sendEmail(message: EmailMessage): Promise<AdapterResult<{ messageId: string }>> {
    try {
      await this.faults.apply('email');
    } catch {
      return unavailable('failure');
    }
    const messageId = this.ids.next('msg');
    this.sent.push({ ...message, messageId, sentAt: this.clock.now() });
    return ok({ messageId });
  }

  /** Newest first. */
  mailbox(): SentEmail[] {
    return [...this.sent].reverse();
  }

  clear(): void {
    this.sent.length = 0;
  }
}
