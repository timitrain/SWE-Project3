import { MockEmailAdapter } from '@/data/adapters/email/mock';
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

  const scheduler = new JobRunner(db.jobs, clock, ids, logger, [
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
    seedDatabase({ db, storage, clock, ids, hashPassword: (p) => hasher.hash(p), password: config.seedPassword });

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
    async reset() {
      db.clearAll();
      storage.clear();
      email.clear();
      faults.reset();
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
