import type {
  CatalogProduct,
  CatalogRefresh,
  FeedSettings,
  Import,
  ImportSource,
  Listing,
  StaleAlert,
  SyncRecord,
  Account,
  Accessibility,
  AuditEntry,
  CodePurpose,
  GeoPoint,
  JobType,
  LicenseDocument,
  LocationStatus,
  Notification,
  Pharmacy,
  RegistryResult,
  RequestKind,
  RequestStatus,
  ScheduledJob,
  SecurityCode,
  VerificationRequest,
  Address,
} from './entities';

/**
 * Repository ports (plan T021; contracts/adapter-ports.md). Relational-shaped so a real database can
 * replace the in-memory mock. Isolation (constitution Principle II) is enforced here:
 *  - PharmacyScopedAccess methods take a PharmacyScope and never a pharmacy ID.
 *  - UnscopedAccess requires an explicit actor and writes an audit entry per call.
 */

declare const scopeBrand: unique symbol;

/** Proof that the caller is the staff member of one pharmacy. Constructed only in interface/access/guards.ts. */
export interface PharmacyScope {
  readonly [scopeBrand]: true;
  readonly accountId: string;
  readonly pharmacyId: string;
}

/** Creates a scope. Architecture test: only src/interface/access/guards.ts may call this. */
export function createPharmacyScope(accountId: string, pharmacyId: string): PharmacyScope {
  return { accountId, pharmacyId } as PharmacyScope;
}

export type Actor = `admin:${string}` | `system:${string}`;

// ---------- accounts and security codes (L2's one permitted data path) ----------

export interface AccountRepository {
  /** Rejects with a conflict when the email already exists (case-insensitive). */
  create(account: Account): Promise<Account>;
  findByEmail(email: string): Promise<Account | null>;
  findById(id: string): Promise<Account | null>;
  update(id: string, patch: Partial<Omit<Account, 'id'>>): Promise<Account>;
  remove(id: string): Promise<void>;
  listUnconfirmedExpired(now: Date): Promise<Account[]>;
}

export interface SecurityCodeRepository {
  create(code: SecurityCode): Promise<SecurityCode>;
  findById(id: string): Promise<SecurityCode | null>;
  /** Latest code that is neither used nor invalidated. */
  latestActive(accountId: string, purpose: CodePurpose): Promise<SecurityCode | null>;
  update(id: string, patch: Partial<Omit<SecurityCode, 'id'>>): Promise<SecurityCode>;
  /** Marks every active code for the account and purpose as invalidated. */
  invalidateActive(accountId: string, purpose: CodePurpose, at: Date): Promise<void>;
  removeForAccount(accountId: string): Promise<void>;
}

// ---------- pharmacy-owned data: scoped access ----------

export interface PharmacyChange {
  expectedVersion: number;
  patch: Partial<Omit<Pharmacy, 'id' | 'ownerAccountId' | 'createdAt' | 'version'>>;
  newRequest?: VerificationRequest;
  newDocument?: LicenseDocument;
  updateRequest?: { id: string; patch: Partial<Omit<VerificationRequest, 'id' | 'pharmacyId'>> };
}

export interface NewRegistration {
  pharmacy: Pharmacy;
  request: VerificationRequest;
  document: LicenseDocument;
}

export interface PharmacyScopedAccess {
  getPharmacy(scope: PharmacyScope): Promise<Pharmacy | null>;
  listRequests(scope: PharmacyScope): Promise<VerificationRequest[]>;
  getRequest(scope: PharmacyScope, requestId: string): Promise<VerificationRequest | null>;
  /** Returns the document only when it belongs to the scope's pharmacy. */
  getDocument(scope: PharmacyScope, documentId: string): Promise<LicenseDocument | null>;
  /**
   * Atomically applies a change to the scope's pharmacy (and optionally its requests and documents).
   * Throws a conflict when `expectedVersion` is stale.
   */
  submitChange(scope: PharmacyScope, change: PharmacyChange): Promise<Pharmacy>;
  /**
   * The only method that takes an account instead of a scope: it creates the pharmacy, request and
   * document together and links the account. Throws a conflict when the account already has a pharmacy.
   */
  registerPharmacy(accountId: string, input: NewRegistration): Promise<Pharmacy>;
}

// ---------- admin and system access (explicit actor, audited) ----------

export interface DecideInput {
  requestId: string;
  expectedRequestVersion: number;
  requestPatch: Partial<Omit<VerificationRequest, 'id' | 'pharmacyId'>>;
  pharmacyPatch?: Partial<Omit<Pharmacy, 'id' | 'ownerAccountId' | 'createdAt' | 'version'>>;
  auditAction: string;
}

export type DecideOutcome =
  | { kind: 'ok'; request: VerificationRequest; pharmacy: Pharmacy }
  | { kind: 'conflict'; request: VerificationRequest | null };

export interface RevokeInput {
  pharmacyId: string;
  expectedPharmacyVersion: number;
  pharmacyPatch: Partial<Omit<Pharmacy, 'id' | 'ownerAccountId' | 'createdAt' | 'version'>>;
  /** The request that verified the pharmacy; the revocation is recorded against it. */
  requestId: string;
  requestPatch: Partial<Omit<VerificationRequest, 'id' | 'pharmacyId'>>;
}

export type RevokeOutcome =
  | { kind: 'ok'; request: VerificationRequest; pharmacy: Pharmacy }
  | { kind: 'conflict' };

export interface LocationPatch {
  location: GeoPoint | null;
  locationStatus: LocationStatus;
  locationRetryAt: Date | null;
}

export interface UnscopedHandle {
  listRequests(filter?: { status?: RequestStatus; kind?: RequestKind }): Promise<VerificationRequest[]>;
  listRequestsForPharmacy(pharmacyId: string): Promise<VerificationRequest[]>;
  getRequest(id: string): Promise<VerificationRequest | null>;
  getPharmacy(id: string): Promise<Pharmacy | null>;
  getDocumentForRequest(requestId: string): Promise<LicenseDocument | null>;
  setRegistryResult(requestId: string, result: RegistryResult): Promise<VerificationRequest | null>;
  /** Atomic compare-and-set: applies only if the request is still pending at the expected version. */
  decide(input: DecideInput): Promise<DecideOutcome>;
  revoke(input: RevokeInput): Promise<RevokeOutcome>;
  listPharmaciesNeedingLocation(): Promise<Pharmacy[]>;
  updateLocation(pharmacyId: string, patch: LocationPatch): Promise<Pharmacy | null>;
  // ---- feature 002 (system jobs) ----
  /**
   * System actors only (refused for `admin:`; FR-027). Returns a scope for the pharmacy so a job uses the
   * same scoped, validating path as a staff request. Audited.
   */
  scopeFor(pharmacyId: string): Promise<PharmacyScope | null>;
  listEnabledFeedsDue(now: Date): Promise<FeedSettings[]>;
  listVerifiedPharmaciesWithFreshness(): Promise<PharmacyFreshness[]>;
  getOwnerAccount(pharmacyId: string): Promise<Account | null>;
}

export interface PharmacyFreshness {
  pharmacy: Pharmacy;
  lastCountingSyncAt: Date | null;
  /** Decision time of the first approved registration or resubmission request. */
  firstVerifiedAt: Date | null;
}

export interface UnscopedAccess {
  forActor(actor: Actor): UnscopedHandle;
}

// ---------- public projection (no private fields) ----------

export interface PublicPharmacyRow {
  id: string;
  name: string;
  address: Address;
  phone: string;
  /** Administrator-reviewed value only; null when never reviewed. */
  accessibility: Accessibility | null;
}

/**
 * Feature 003: one in-stock listing of a verified pharmacy, public fields only (data-model.md PublicListingRow).
 * There is deliberately no field for a license number, feed setting, import, owner, claimed or pending
 * accessibility value, or version: the type cannot carry private data.
 */
export interface PublicListingRow {
  pharmacyId: string;
  name: string;
  address: Address;
  phone: string;
  contactEmail: string | null;
  location: GeoPoint;
  /** Administrator-reviewed value only; null when never reviewed. */
  accessibilityReviewed: Accessibility | null;
  lastCountingSyncAt: Date | null;
  firstVerifiedAt: Date | null;
  catalogId: string;
  stock: number;
  priceCents: number;
}

/** The pharmacy fields of a PublicListingRow without the listing fields (verified pharmacies only). */
export type PublicPharmacyDetailsRow = Omit<PublicListingRow, 'catalogId' | 'stock' | 'priceCents'>;

export interface PublicDirectory {
  listVerified(): Promise<PublicPharmacyRow[]>;
  /** Verified pharmacies only, stock above zero, requested products, valid price and location only. */
  listingsFor(catalogIds: string[]): Promise<PublicListingRow[]>;
  /** One verified pharmacy, or null when it is not verified or does not exist (indistinguishable). */
  pharmacy(id: string): Promise<PublicPharmacyDetailsRow | null>;
}

// ---------- outbox, jobs, audit ----------

export interface NotificationOutbox {
  add(n: Notification): Promise<Notification>;
  findById(id: string): Promise<Notification | null>;
  update(id: string, patch: Partial<Omit<Notification, 'id'>>): Promise<Notification>;
  /** Pending notifications whose next attempt is due. */
  listPendingDue(now: Date): Promise<Notification[]>;
  list(): Promise<Notification[]>;
  /** Pending notifications for one recipient (used by tests and the demo mailbox). */
  listForRecipient(accountId: string): Promise<Notification[]>;
}

export interface JobTable {
  get(type: JobType): Promise<ScheduledJob | null>;
  upsert(job: ScheduledJob): Promise<ScheduledJob>;
  list(): Promise<ScheduledJob[]>;
}

export interface AuditLog {
  append(entry: AuditEntry): Promise<void>;
  list(): Promise<AuditEntry[]>;
}

// ---------- feature 002: listings, imports, sync records, feed settings (pharmacy-owned, scoped) ----------

export interface UpsertListingInput {
  catalogId: string;
  stock: number;
  priceCents: number;
  /** Written in the same step only when the values actually changed. */
  syncIfChanged: SyncRecord | null;
}

export interface CommitImportInput {
  /** The finished import (status `finished`) built by Feed Import. */
  import: Import;
  /** Valid rows to write to listings (empty when nothing was accepted). */
  rows: Array<{ catalogId: string; stock: number; priceCents: number }>;
  /** Written with the import; `counts` is true when at least one valid row was accepted. */
  sync: SyncRecord;
}

export interface LatestImports {
  csv: { finished: Import | null; failed: Import | null };
  feed: { finished: Import | null; failed: Import | null };
}

/** Every method takes a PharmacyScope and never a pharmacy ID (constitution Principle II). */
export interface PharmacyDataAccess {
  listListings(scope: PharmacyScope): Promise<Listing[]>;
  getListing(scope: PharmacyScope, catalogId: string): Promise<Listing | null>;
  upsertListing(scope: PharmacyScope, input: UpsertListingInput): Promise<{ listing: Listing; changed: boolean }>;
  /**
   * ATOMIC: valid rows + sync record + import result. Replaces the previous finished (and failed) import
   * of the same source. Throws and changes nothing if any step fails.
   */
  commitImport(scope: PharmacyScope, input: CommitImportInput): Promise<Import>;
  /** Records a failed import (listings unchanged); replaces only the previous failed import of its source. */
  recordFailedImport(scope: PharmacyScope, failed: Import): Promise<Import>;
  latestImports(scope: PharmacyScope): Promise<LatestImports>;
  getImport(scope: PharmacyScope, importId: string): Promise<Import | null>;
  latestCountingSync(scope: PharmacyScope): Promise<SyncRecord | null>;
  recordSync(scope: PharmacyScope, record: SyncRecord): Promise<SyncRecord>;
  getFeedSettings(scope: PharmacyScope): Promise<FeedSettings | null>;
  saveFeedSettings(scope: PharmacyScope, settings: FeedSettings): Promise<FeedSettings>;
}

// ---------- feature 002: catalog (system-owned, read-only to staff) ----------

export interface CatalogRefreshInput {
  run: CatalogRefresh;
}

export interface CatalogPage {
  items: CatalogProduct[];
  next: string | null;
}

export interface CatalogRepository {
  search(q: string, cursor: string | null, limit: number): Promise<CatalogPage>;
  get(catalogId: string): Promise<CatalogProduct | null>;
  getMany(catalogIds: string[]): Promise<Map<string, CatalogProduct>>;
  /** Feature 003: active products whose brand or generic name starts with the term, case-insensitively, each once. */
  matchByNamePrefix(term: string): Promise<CatalogProduct[]>;
  /** ATOMIC: add, update, discontinue (never delete) and reactivate, plus the refresh row. Refresh and seed only. */
  applyRefresh(
    products: Array<Omit<CatalogProduct, 'status' | 'refreshedAt'>>,
    run: Omit<CatalogRefresh, 'added' | 'updated' | 'discontinued' | 'failureKind' | 'outcome'>,
  ): Promise<CatalogRefresh>;
  recordFailedRefresh(run: Omit<CatalogRefresh, 'added' | 'updated' | 'discontinued' | 'outcome'> & { failureKind: NonNullable<CatalogRefresh['failureKind']> }): Promise<CatalogRefresh>;
  latestRefresh(): Promise<CatalogRefresh | null>;
}

export interface StaleAlertRepository {
  /** Unique on (pharmacyId, periodKey) among alerts that are not `cancelled`. */
  createIfAbsent(alert: StaleAlert): Promise<{ created: boolean; alert: StaleAlert }>;
  get(id: string): Promise<StaleAlert | null>;
  update(id: string, patch: Partial<Omit<StaleAlert, 'id'>>): Promise<StaleAlert>;
  /** Cancels the pharmacy's pending alert and its outbox notification; returns how many were cancelled. */
  cancelPendingFor(pharmacyId: string): Promise<number>;
}

export type { ImportSource };

/** Everything the composition root wires up for L2 and L3. */
export interface Database {
  accounts: AccountRepository;
  codes: SecurityCodeRepository;
  scoped: PharmacyScopedAccess;
  unscoped: UnscopedAccess;
  directory: PublicDirectory;
  outbox: NotificationOutbox;
  jobs: JobTable;
  audit: AuditLog;
  dataAccess: PharmacyDataAccess;
  catalog: CatalogRepository;
  staleAlerts: StaleAlertRepository;
  /** Demo/test only: wipe all tables. */
  clearAll(): void;
}
