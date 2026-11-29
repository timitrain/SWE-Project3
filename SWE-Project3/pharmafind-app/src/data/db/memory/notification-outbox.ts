import { notFound } from '@/shared/errors';
import type { Notification } from '../entities';
import type { NotificationOutbox } from '../ports';
import { clone, type MemoryStore } from './store';

/**
 * In-memory notification outbox: status and retry fields (data-model.md Notification.status,
 * Notification.retryCount, Notification.nextAttemptAt) and the link to the security code that the retry
 * job checks before resending (data-model.md Notification.relatedCodeId).
 */
export class MemoryNotificationOutbox implements NotificationOutbox {
  constructor(private readonly store: MemoryStore) {}

  async add(n: Notification): Promise<Notification> {
    this.store.notifications.set(n.id, clone(n));
    return clone(n);
  }

  async findById(id: string): Promise<Notification | null> {
    const n = this.store.notifications.get(id);
    return n ? clone(n) : null;
  }

  async update(id: string, patch: Partial<Omit<Notification, 'id'>>): Promise<Notification> {
    const current = this.store.notifications.get(id);
    if (!current) throw notFound('Notification not found.');
    const next = { ...current, ...clone(patch) };
    this.store.notifications.set(id, next);
    return clone(next);
  }

  async listPendingDue(now: Date): Promise<Notification[]> {
    return [...this.store.notifications.values()]
      .filter((n) => n.status === 'pending' && (n.nextAttemptAt === null || n.nextAttemptAt.getTime() <= now.getTime()))
      .map(clone);
  }

  async list(): Promise<Notification[]> {
    return [...this.store.notifications.values()].map(clone);
  }

  async listForRecipient(accountId: string): Promise<Notification[]> {
    return [...this.store.notifications.values()].filter((n) => n.recipientAccountId === accountId).map(clone);
  }
}
