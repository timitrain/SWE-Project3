import type { NotificationType } from '@/data/db/entities';
import type { AdapterResult } from '@/shared/result';

/** Email adapter port (contracts/adapter-ports.md). Never returns `no_match`. */
export interface EmailMessage {
  to: string;
  subject: string;
  body: string;
  kind: NotificationType;
}

export interface EmailAdapter {
  sendEmail(message: EmailMessage): Promise<AdapterResult<{ messageId: string }>>;
}
