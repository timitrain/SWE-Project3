import type { AccountRepository, SecurityCodeRepository } from '@/data/db/ports';
import type { NotificationService } from '@/logic/notifications/notification-service';
import type { Clock } from '@/shared/clock';

/**
 * Purges unconfirmed accounts past their 24-hour lifetime (plan T063, FR-001a). Uses
 * data-model.md Account.expiresAt and Account.confirmedAt: only unconfirmed, expired accounts are removed,
 * together with their codes and any queued code emails.
 */
export interface PurgeDeps {
  accounts: AccountRepository;
  codes: SecurityCodeRepository;
  notifications: NotificationService;
  clock: Clock;
}

export async function purgeUnconfirmedAccounts(d: PurgeDeps): Promise<number> {
  const expired = await d.accounts.listUnconfirmedExpired(d.clock.now());
  for (const a of expired) {
    // Drop queued code emails first so no copy of a code lingers in the outbox.
    const ids: string[] = [];
    for (const purpose of ['confirm_email', 'reset_password'] as const) {
      const active = await d.codes.latestActive(a.id, purpose);
      if (active) ids.push(active.id);
    }
    await d.notifications.discardPendingForCodes(ids);
    await d.codes.removeForAccount(a.id);
    await d.accounts.remove(a.id);
  }
  return expired.length;
}
