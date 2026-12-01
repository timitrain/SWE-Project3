import type {
  CatalogProduct,
  CatalogRefresh,
  FeedSettings,
  Import,
  Listing,
  StaleAlert,
  SyncRecord,
  Account,
  AuditEntry,
  JobType,
  LicenseDocument,
  Notification,
  Pharmacy,
  ScheduledJob,
  SecurityCode,
  VerificationRequest,
} from '../entities';

/**
 * In-memory tables (plan T022, research R-02). Every operation in the repositories runs synchronously
 * inside a single async function, so each is its own critical section (research R-12).
 * Values are cloned on the way in and out so callers cannot mutate stored rows.
 */
export class MemoryStore {
  accounts = new Map<string, Account>();
  codes = new Map<string, SecurityCode>();
  pharmacies = new Map<string, Pharmacy>();
  requests = new Map<string, VerificationRequest>();
  documents = new Map<string, LicenseDocument>();
  notifications = new Map<string, Notification>();
  jobs = new Map<JobType, ScheduledJob>();
  audit: AuditEntry[] = [];
  // feature 002
  catalog = new Map<string, CatalogProduct>();
  catalogRefreshes: CatalogRefresh[] = [];
  listings = new Map<string, Listing>();
  imports = new Map<string, Import>();
  syncRecords: SyncRecord[] = [];
  feeds = new Map<string, FeedSettings>();
  staleAlerts = new Map<string, StaleAlert>();

  clear(): void {
    this.accounts.clear();
    this.codes.clear();
    this.pharmacies.clear();
    this.requests.clear();
    this.documents.clear();
    this.notifications.clear();
    this.jobs.clear();
    this.audit = [];
    this.catalog.clear();
    this.catalogRefreshes = [];
    this.listings.clear();
    this.imports.clear();
    this.syncRecords = [];
    this.feeds.clear();
    this.staleAlerts.clear();
  }
}

export function clone<T>(value: T): T {
  return structuredClone(value);
}

export const AUDIT_LIMIT = 10_000;
