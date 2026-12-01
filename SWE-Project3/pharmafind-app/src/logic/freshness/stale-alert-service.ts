import type { Notification } from '@/data/db/entities';
import type { PharmacyDataAccess, StaleAlertRepository, UnscopedAccess } from '@/data/db/ports';
import type { NotificationService } from '@/logic/notifications/notification-service';
import type { AppConfig } from '@/shared/config';
import type { Clock } from '@/shared/clock';
import type { IdGenerator } from '@/shared/ids';
import type { Logger } from '@/shared/logger';

/**
 * Stale-data alert policy (US5, FR-022 to FR-025, research R-08). A stale period is identified by its
 * reference time (the last update that counts, or the first-verification time). At most one alert exists
 * per pharmacy and period; an update that counts cancels a pending alert; a send guard also stops a retry
 * when the pharmacy is no longer verified or its data is no longer stale. The repository only persists:
 * these rules live here. Cites data-model.md StaleAlert.periodKey, StaleAlert.status, StaleAlert.attempts,
 * StaleAlert.notificationId, StaleAlert.pharmacyId, StaleAlert.sentAt.
 */
export interface StaleCheckSummary extends Record<string, unknown> {
  checked: number;
  created: number;
  queued: number;
}

export interface StaleDeps {
  alerts: StaleAlertRepository;
  unscoped: UnscopedAccess;
  data: PharmacyDataAccess;
  notifications: NotificationService;
  clock: Clock;
  ids: IdGenerator;
  config: AppConfig;
  logger: Logger;
}

export class StaleAlertService {
  constructor(private readonly d: StaleDeps) {}

  /** Called after every update that counts (manual save, accepted CSV or feed pull). */
  async cancelPending(pharmacyId: string): Promise<number> {
    return this.d.alerts.cancelPendingFor(pharmacyId);
  }

  private isStale(reference: Date): boolean {
    return this.d.clock.now().getTime() - reference.getTime() > this.d.config.staleHours * 3_600_000;
  }

  /** The check job: one alert per stale period for every verified pharmacy whose data is out of date. */
  async checkAll(): Promise<StaleCheckSummary> {
    const handle = this.d.unscoped.forActor('system:check-stale-data');
    const rows = await handle.listVerifiedPharmaciesWithFreshness();
    let created = 0;
    let queued = 0;
    for (const row of rows) {
      const reference = row.lastCountingSyncAt ?? row.firstVerifiedAt;
      if (!reference || !this.isStale(reference)) continue;
      const now = this.d.clock.now();
      const made = await this.d.alerts.createIfAbsent({
        id: this.d.ids.next('sal'),
        pharmacyId: row.pharmacy.id,
        periodKey: reference.toISOString(),
        status: 'pending',
        attempts: 0,
        notificationId: null,
        createdAt: now,
        sentAt: null,
      });
      if (!made.created) continue;
      created++;
      const owner = await handle.getOwnerAccount(row.pharmacy.id);
      if (!owner) {
        await this.d.alerts.update(made.alert.id, { status: 'cancelled' });
        continue;
      }
      // Only the owner of the pharmacy this alert concerns receives it (FR-025).
      const sent = await this.d.notifications.queueStaleAlert({ accountId: owner.id, pharmacyName: row.pharmacy.name, lastUpdated: reference, alertId: made.alert.id });
      if (sent.notificationId) await this.d.alerts.update(made.alert.id, { notificationId: sent.notificationId });
      queued++;
    }
    return { checked: rows.length, created, queued };
  }

  /** Send guard for `stale_alert` mail: still pending, still verified, still stale for the same period. */
  readonly guard = async (n: Notification): Promise<boolean> => {
    if (!n.relatedAlertId) return false;
    const alert = await this.d.alerts.get(n.relatedAlertId);
    if (!alert || alert.status !== 'pending') return false;
    const ok = await this.stillApplies(alert.pharmacyId, alert.periodKey);
    if (!ok) await this.d.alerts.update(alert.id, { status: 'cancelled' });
    return ok;
  };

  /** Keeps the alert's status and attempts current after each send attempt. */
  readonly onAttempt = async (n: Notification, delivered: boolean): Promise<void> => {
    if (!n.relatedAlertId) return;
    const alert = await this.d.alerts.get(n.relatedAlertId);
    if (!alert || alert.status === 'cancelled') return;
    await this.d.alerts.update(alert.id, delivered ? { attempts: alert.attempts + 1, status: 'sent', sentAt: this.d.clock.now() } : { attempts: alert.attempts + 1 });
  };

  private async stillApplies(pharmacyId: string, periodKey: string): Promise<boolean> {
    const handle = this.d.unscoped.forActor('system:stale-alert-guard');
    const pharmacy = await handle.getPharmacy(pharmacyId);
    if (!pharmacy || pharmacy.verificationStatus !== 'verified') return false;
    const scope = await handle.scopeFor(pharmacyId);
    if (!scope) return false;
    const last = await this.d.data.latestCountingSync(scope);
    let reference: Date | null = last?.at ?? null;
    if (!reference) {
      for (const r of await handle.listRequestsForPharmacy(pharmacyId)) {
        if (r.status !== 'approved' || !r.decidedAt || (r.kind !== 'registration' && r.kind !== 'resubmission')) continue;
        if (!reference || r.decidedAt.getTime() < reference.getTime()) reference = r.decidedAt;
      }
    }
    if (!reference || reference.toISOString() !== periodKey) return false;
    return this.isStale(reference);
  }
}
