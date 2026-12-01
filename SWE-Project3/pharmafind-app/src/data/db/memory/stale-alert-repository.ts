import { notFound } from '@/shared/errors';
import type { StaleAlert } from '../entities';
import type { StaleAlertRepository } from '../ports';
import { clone, type MemoryStore } from './store';

/**
 * In-memory stale alerts (data-model.md StaleAlert.periodKey, StaleAlert.status, StaleAlert.attempts,
 * StaleAlert.notificationId). One alert per (pharmacy, stale period) among alerts that are not `cancelled`.
 * The rules that decide when to create or cancel an alert are L3; this only persists them.
 */
export class MemoryStaleAlertRepository implements StaleAlertRepository {
  constructor(private readonly store: MemoryStore) {}

  async createIfAbsent(alert: StaleAlert): Promise<{ created: boolean; alert: StaleAlert }> {
    for (const a of this.store.staleAlerts.values()) {
      if (a.pharmacyId === alert.pharmacyId && a.periodKey === alert.periodKey && a.status !== 'cancelled') {
        return { created: false, alert: clone(a) };
      }
    }
    this.store.staleAlerts.set(alert.id, clone(alert));
    return { created: true, alert: clone(alert) };
  }

  async get(id: string): Promise<StaleAlert | null> {
    const a = this.store.staleAlerts.get(id);
    return a ? clone(a) : null;
  }

  async update(id: string, patch: Partial<Omit<StaleAlert, 'id'>>): Promise<StaleAlert> {
    const current = this.store.staleAlerts.get(id);
    if (!current) throw notFound('Alert not found.');
    const next = { ...current, ...clone(patch) };
    this.store.staleAlerts.set(id, next);
    return clone(next);
  }

  async cancelPendingFor(pharmacyId: string): Promise<number> {
    let n = 0;
    for (const [id, a] of this.store.staleAlerts) {
      if (a.pharmacyId !== pharmacyId || a.status !== 'pending') continue;
      this.store.staleAlerts.set(id, { ...a, status: 'cancelled' });
      if (a.notificationId) {
        const note = this.store.notifications.get(a.notificationId);
        if (note && note.status === 'pending') this.store.notifications.set(note.id, { ...note, status: 'cancelled', nextAttemptAt: null });
      }
      n++;
    }
    return n;
  }
}
