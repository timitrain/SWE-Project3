import { MockDirectionsAdapter } from '@/data/adapters/directions/mock';
import { MockDrugReferenceAdapter } from '@/data/adapters/drug-reference/mock';
import { MockEmailAdapter } from '@/data/adapters/email/mock';
import { MockPosFeedAdapter } from '@/data/adapters/pos-feed/mock';
import { FaultInjector } from '@/data/adapters/fault-injection';
import { MockGeocodingAdapter } from '@/data/adapters/geocoding/mock';
import { MockLicenseCheckAdapter } from '@/data/adapters/license-check/mock';
import { createMemoryDatabase } from '@/data/db/memory';
import type { Database } from '@/data/db/ports';
import { seedDatabase } from '@/data/db/seed';
import { MemoryFileStorage } from '@/data/storage/memory-storage';
import { AccountService } from '@/interface/access/account-service';
import { AccessGuards } from '@/interface/access/guards';
import { createPasswordHasher, type PasswordHasher } from '@/interface/access/password';
import { SecurityCodes } from '@/interface/access/security-codes';
import { createSessionTokens, type SessionTokens } from '@/interface/access/session';
import { SlidingWindowRateLimiter, type RateLimiter } from '@/interface/http/rate-limiter';
import { CatalogService } from '@/logic/catalog/catalog-service';
import { RefreshService } from '@/logic/catalog/refresh-service';
import { refreshCatalog } from '@/logic/scheduler/jobs/refresh-catalog';
import { FeedCredential } from '@/logic/feed/feed-credential';
import { FeedPuller } from '@/logic/feed/feed-puller';
import { FeedSettingsService } from '@/logic/feed/feed-settings-service';
import { pullFeeds } from '@/logic/scheduler/jobs/pull-feeds';
import { FeedImportService } from '@/logic/feed-import/feed-import-service';
import { ImportCommit } from '@/logic/feed-import/import-commit';
import { ListingService } from '@/logic/listings/listing-service';
import { DashboardService } from '@/logic/freshness/dashboard-service';
import { checkStaleData } from '@/logic/scheduler/jobs/check-stale-data';
import { CompareService } from '@/logic/search/compare-service';
import { DirectionsService } from '@/logic/search/directions-service';
import { DetailsService } from '@/logic/search/details-service';
import { SearchService } from '@/logic/search/search-service';
import { StaleAlertService } from '@/logic/freshness/stale-alert-service';
import { ProfileService } from '@/logic/pharmacy/profile-service';
import { OwnPharmacyService } from '@/logic/pharmacy/own-pharmacy-service';
import { DocumentService } from '@/logic/pharmacy/document-service';
import { RegistrationService } from '@/logic/pharmacy/registration-service';
import { VisibilityService } from '@/logic/pharmacy/visibility';
import { VerificationService } from '@/logic/pharmacy/verification-service';
import { retryEmails } from '@/logic/scheduler/jobs/retry-emails';
import { retryGeocoding } from '@/logic/scheduler/jobs/retry-geocoding';
import { NotificationService } from '@/logic/notifications/notification-service';
import { purgeUnconfirmedAccounts } from '@/logic/scheduler/jobs/purge-unconfirmed-accounts';
import { JobRunner } from '@/logic/scheduler/runner';
import { loadConfig, type AppConfig } from '@/shared/config';
import { DemoClock } from '@/shared/clock';
import { RandomIdGenerator } from '@/shared/ids';
import { createLogger, type Logger } from '@/shared/logger';

/**
 * Composition root (plan T042, research R-02, R-06): wires ports to the in-memory/mock implementations
 * and holds a process-wide singleton. Imported only by route handlers (architecture rule).
 */
export interface Container {
  config: AppConfig;
  clock: DemoClock;
  ids: RandomIdGenerator;
  logger: Logger;
  faults: FaultInjector;
  db: Database;
  storage: MemoryFileStorage;
  email: MockEmailAdapter;
  license: MockLicenseCheckAdapter;
  geocoder: MockGeocodingAdapter;
  drugReference: MockDrugReferenceAdapter;
  directions: MockDirectionsAdapter;
  posFeed: MockPosFeedAdapter;
  hasher: PasswordHasher;
  tokens: SessionTokens;
  limiter: RateLimiter;
  guards: AccessGuards;
  notifications: NotificationService;
  securityCodes: SecurityCodes;
  auth: AccountService;
  documents: DocumentService;
  ownPharmacy: OwnPharmacyService;
  profile: ProfileService;
  verification: VerificationService;
  visibility: VisibilityService;
  registration: RegistrationService;
  scheduler: JobRunner;
  refresh: RefreshService;
  staleAlertService: StaleAlertService;
  listings: ListingService;
  feedImport: FeedImportService;
  dashboard: DashboardService;
  search: SearchService;
  compare: CompareService;
  details: DetailsService;
  directionsService: DirectionsService;
  feedSettings: FeedSettingsService;
  feedPuller: FeedPuller;
  catalogService: CatalogService;
  /** Wipes all mock state and re-seeds (demo "reset" control and tests). */
  reset(): Promise<void>;
}

export interface BuildOptions {
  config?: Partial<AppConfig>;
  env?: NodeJS.ProcessEnv;
  seed?: boolean;
  /** scrypt cost; tests use a small value for speed. */
  hasherCost?: { N: number; r: number; p: number };
  clockAt?: Date;
  logger?: Logger;
}

export async function buildContainer(opts: BuildOptions = {}): Promise<Container> {
  const config = loadConfig(opts.env ?? process.env, opts.config);
  const clock = new DemoClock(opts.clockAt);
  const ids = new RandomIdGenerator();
  const logger = opts.logger ?? createLogger();
  const faults = new FaultInjector();
  const db = createMemoryDatabase(clock, ids);
  const storage = new MemoryFileStorage(ids);
  const email = new MockEmailAdapter(faults, clock, ids);
  const license = new MockLicenseCheckAdapter(faults);
  const geocoder = new MockGeocodingAdapter(faults);
  const drugReference = new MockDrugReferenceAdapter(faults);
  const directions = new MockDirectionsAdapter(faults, config.transitMaxMiles);
  const posFeed = new MockPosFeedAdapter(faults);
  const hasher = createPasswordHasher(opts.hasherCost);
  const tokens = createSessionTokens(config.sessionSecret, config.sessionHours);
  const limiter = new SlidingWindowRateLimiter(clock);
  const guards = new AccessGuards(db.accounts, tokens, clock);
  const notifications = new NotificationService({ outbox: db.outbox, email, accounts: db.accounts, codes: db.codes, clock, ids, config, logger });

  const securityCodes = new SecurityCodes(db.codes, notifications, clock, ids, config);
  const auth = new AccountService({ accounts: db.accounts, codes: db.codes, securityCodes, hasher, tokens, limiter, clock, ids, config });

  const documents = new DocumentService(storage, config, ids, clock);
  const ownPharmacy = new OwnPharmacyService(db.scoped, documents);
  const profile = new ProfileService({ scoped: db.scoped, geocoder, documents, clock, ids, config, logger });
  const registration = new RegistrationService({ scoped: db.scoped, geocoder, documents, clock, ids, config, logger });

  const verification = new VerificationService({ unscoped: db.unscoped, license, notifications, documents, clock, config, logger });

  const visibility = new VisibilityService(db.directory);
  const refresh = new RefreshService({ adapter: drugReference, catalog: db.catalog, clock, ids, config, logger });
  const catalogService = new CatalogService(db.catalog);
  const staleAlertService = new StaleAlertService({ alerts: db.staleAlerts, unscoped: db.unscoped, data: db.dataAccess, notifications, clock, ids, config, logger });
  notifications.registerGuard('stale_alert', staleAlertService.guard);
  notifications.registerListener('stale_alert', staleAlertService.onAttempt);
  const afterCountingUpdate = async (pharmacyId: string) => {
    await staleAlertService.cancelPending(pharmacyId);
  };
  const importCommit = new ImportCommit({ data: db.dataAccess, clock, ids, logger, afterCountingUpdate });
  const feedImport = new FeedImportService({ catalog: db.catalog, commit: importCommit, clock, config });
  const dashboard = new DashboardService({ scoped: db.scoped, data: db.dataAccess, catalog: db.catalog, clock, config });
  const feedCredential = new FeedCredential(config.feedSecret);
  const feedSettings = new FeedSettingsService({ data: db.dataAccess, feed: posFeed, credential: feedCredential, clock, config, logger });
  const feedPuller = new FeedPuller({ unscoped: db.unscoped, data: db.dataAccess, feed: posFeed, imports: feedImport, commit: importCommit, credential: feedCredential, clock, ids, config, logger });
  const search = new SearchService({ catalog: db.catalog, visibility, geocoder, clock, config, logger });
  const compare = new CompareService({ catalog: db.catalog, visibility, clock, config });
  const details = new DetailsService({ catalog: db.catalog, visibility, geocoder, clock, config, logger });
  const directionsService = new DirectionsService({ directions, visibility, config, logger });
  const listings = new ListingService({ data: db.dataAccess, catalog: db.catalog, clock, ids, afterCountingUpdate });

  const scheduler = new JobRunner(db.jobs, clock, ids, logger, [
    {
      name: 'check-stale-data',
      type: 'check_stale_data',
      intervalMinutes: 15,
      run: async () => ({ ...(await checkStaleData(staleAlertService)) }),
    },
    {
      name: 'pull-feeds',
      type: 'pull_feeds',
      intervalMinutes: 15,
      run: async () => ({ ...(await pullFeeds(feedPuller)) }),
    },
    {
      name: 'refresh-catalog',
      type: 'refresh_catalog',
      intervalMinutes: 1440,
      run: async () => ({ ...(await refreshCatalog(refresh)) }),
      nextDelayMinutes: (s) => (s.failed === true ? config.catalogRetryMinutes : undefined),
    },
    {
      name: 'purge-unconfirmed-accounts',
      type: 'purge_unconfirmed_accounts',
      intervalMinutes: 60,
      run: async () => ({ purged: await purgeUnconfirmedAccounts({ accounts: db.accounts, codes: db.codes, notifications, clock }) }),
    },
    {
      name: 'retry-geocoding',
      type: 'retry_geocoding',
      intervalMinutes: config.geocodeRetryMinutes,
      run: async () => ({ ...(await retryGeocoding({ unscoped: db.unscoped, geocoder, clock, config, logger })) }),
    },
    {
      name: 'retry-emails',
      type: 'retry_emails',
      intervalMinutes: config.emailRetryMinutes,
      run: async () => ({ ...(await retryEmails(notifications)) }),
    },
  ]);

  const doSeed = () =>
    seedDatabase({ db, storage, clock, ids, hashPassword: (p) => hasher.hash(p), password: config.seedPassword }).then(async () => {
      // The catalog is loaded by a real refresh from reference version 1 (research R-14).
      await refresh.run();
    });

  if (opts.seed !== false) await doSeed();

  return {
    config,
    clock,
    ids,
    logger,
    faults,
    db,
    storage,
    email,
    license,
    geocoder,
    drugReference,
    directions,
    posFeed,
    hasher,
    tokens,
    limiter,
    guards,
    notifications,
    securityCodes,
    auth,
    documents,
    ownPharmacy,
    profile,
    verification,
    visibility,
    registration,
    scheduler,
    refresh,
    catalogService,
    staleAlertService,
    listings,
    feedImport,
    dashboard,
    search,
    compare,
    details,
    directionsService,
    feedSettings,
    feedPuller,
    async reset() {
      db.clearAll();
      storage.clear();
      email.clear();
      faults.reset();
      drugReference.reset();
      posFeed.reset();
      limiter.reset();
      clock.reset();
      await doSeed();
    },
  };
}

const KEY = '__pharmafind_container__';

/** Process-wide singleton (per warm serverless instance). */
export function getContainer(): Promise<Container> {
  const g = globalThis as unknown as Record<string, Promise<Container> | undefined>;
  let p = g[KEY];
  if (!p) {
    p = buildContainer();
    g[KEY] = p;
  }
  return p;
}
