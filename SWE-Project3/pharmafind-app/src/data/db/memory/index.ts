import type { Clock } from '@/shared/clock';
import type { IdGenerator } from '@/shared/ids';
import type { Database } from '../ports';
import { MemoryAccountRepository } from './account-repository';
import { MemoryAuditLog } from './audit-log';
import { MemoryCatalogRepository } from './catalog-repository';
import { MemoryPharmacyDataAccess } from './pharmacy-data-access';
import { MemoryStaleAlertRepository } from './stale-alert-repository';
import { MemoryJobTable } from './job-table';
import { MemoryNotificationOutbox } from './notification-outbox';
import { MemoryPharmacyScopedAccess } from './pharmacy-scoped-access';
import { MemoryPublicDirectory } from './public-directory';
import { MemorySecurityCodeRepository } from './security-code-repository';
import { MemoryStore } from './store';
import { MemoryUnscopedAccess } from './unscoped-access';

/** Builds the in-memory Database (plan T022 to T027). */
export function createMemoryDatabase(clock: Clock, ids: IdGenerator): Database {
  const store = new MemoryStore();
  return {
    accounts: new MemoryAccountRepository(store),
    codes: new MemorySecurityCodeRepository(store),
    scoped: new MemoryPharmacyScopedAccess(store),
    unscoped: new MemoryUnscopedAccess(store, clock, ids),
    directory: new MemoryPublicDirectory(store),
    outbox: new MemoryNotificationOutbox(store),
    jobs: new MemoryJobTable(store),
    audit: new MemoryAuditLog(store),
    dataAccess: new MemoryPharmacyDataAccess(store, clock, ids),
    catalog: new MemoryCatalogRepository(store),
    staleAlerts: new MemoryStaleAlertRepository(store),
    clearAll: () => store.clear(),
  };
}
