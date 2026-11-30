# Adapter, Feed Import and Repository Ports (L3 to L4 contract)

Extends [001's adapter ports](../../001-pharmacy-account-verification/contracts/adapter-ports.md). The
shared `AdapterResult<T>` (`ok` | `no_match` | `unavailable`), `callAdapter` timeouts (default 3 s),
`FaultInjector`, `FileStorage`, `Clock` and `IdGenerator` are reused unchanged. Ports live in
`pharmafind-app/src/data/**/port.ts`; each ships with a mock chosen by `ADAPTER_MODE`. Ports expose
Pharmafind's own types only: no raw or vendor-shaped types, no translation layer.

## DrugReferenceAdapter (used by the catalog refresh)

```ts
interface ReferenceProduct {        // already Pharmafind's standard format and catalog IDs
  catalogId: string;                // PF-000123
  brandName: string; genericName: string;
  dosageForm: string; strength: string; packSize: string;
  prescriptionOnly: boolean; generalInfo: string;
}
interface DrugReferenceAdapter {
  fetchCatalog(): Promise<AdapterResult<{ products: ReferenceProduct[] }>>;  // never 'no_match'
}
```

Mock: fixture of about 40 products in three versions (v1, v2, v3), version chosen by the demo control;
fault modes `none`, `unavailable`, `slow`. Degraded behaviour: `unavailable` or invalid content (checked
by the refresh's schema, not the adapter) → catalog unchanged, failed `CatalogRefresh` recorded, job
retried after 60 minutes; saves and imports keep validating against the catalog already held (FR-032,
SC-012).

## PosFeedAdapter (used by feed settings and the feed puller) — one-to-many

```ts
interface FeedConnection {          // one adapter serves every pharmacy: the connection says which
  pharmacyId: string;
  address: string;                  // https URL
  credential: string | null;        // plain key, in memory only for the call; never logged
}
interface PosFeedAdapter {
  testConnection(c: FeedConnection): Promise<AdapterResult<{ reachable: true }>>;
  pullFeed(c: FeedConnection): Promise<AdapterResult<{ content: string }>>;  // content = standard CSV text
}
```

Result meaning: `ok` = reached it (and, for a pull, got content); `no_match` = the feed answered "no"
(unknown address, credential refused): shown as "the feed refused the connection"; `unavailable` = no
answer in time: shown as a connection problem, never as an input error (Principle IV). The returned
`content` goes unchanged into Feed Import; no parser exists in the adapter.

Mock: a table of demo addresses (`https://pos.demo/feeds/<name>`) that generate standard-format CSV for
the connecting pharmacy; special addresses return a feed with some bad rows, a wrong-format feed, a
credential refusal, or never answer. Fault modes apply to all addresses. Degraded behaviour: failed test
→ feed not enabled; failed or non-conforming pull → listings unchanged, failure recorded on the feed
settings and the import list, shown on the dashboard (FR-013, FR-015).

## EmailAdapter (reused)

Stale alerts are sent through 001's `NotificationService` and `EmailAdapter`. New notification type
`stale_alert`, retried about every 5 minutes by the existing `retry-emails` job; a send guard cancels the
retry when the alert is no longer pending, the pharmacy is no longer verified or its data is no longer stale.

## Feed Import (L3 service port used by L2 routes and the feed puller)

```ts
interface FeedImportService {
  /** CSV upload or feed content. All whole-file and row checks happen here, nowhere else. */
  importContent(scope: PharmacyScope, input: {
    source: 'csv' | 'feed';
    content: Uint8Array | string;
    fileName: string | null;
    mode: 'auto' | 'inline';        // 'auto' lets files over the row threshold run in the background
  }): Promise<ImportOutcome>;
}
type ImportOutcome =
  | { kind: 'finished'; import: Import }            // summary available now
  | { kind: 'processing'; import: Import }          // large file accepted; work continues
  | { kind: 'busy' }                                // another CSV upload is still processing (409); never returned for a feed pull
  | { kind: 'rejected'; import: Import };           // whole file rejected; nothing saved
```

Order of checks: size and type → decode → header → row count → `pharmacy_id` → (inline, or later in the
background) row checks → one atomic commit of listings, sync record and import result.

## Repository ports (data/db)

New scoped port: every method takes a `PharmacyScope` and no pharmacy ID.

```ts
interface PharmacyDataAccess {
  // listings
  listListings(scope): Promise<Listing[]>;
  getListing(scope, catalogId): Promise<Listing | null>;
  upsertListing(scope, input: { catalogId; stock; priceCents; sync: SyncRecordInput | null }):
    Promise<{ listing: Listing; changed: boolean }>;      // atomic with its sync record
  // imports
  startImport(scope, import: NewImport): Promise<{ kind: 'ok'; import } | { kind: 'busy' }>;  // compare-and-set: one processing CSV import per pharmacy (feed pulls skip it); first marks a processing import older than importStuckMinutes as failed
  commitImport(scope, importId, result: {            // ATOMIC: listings + sync record + import result (+ cancels pending alert)
    rows: { catalogId; stock; priceCents }[]; patch: ImportResultPatch; sync: SyncRecordInput }): Promise<Import>;
  failImport(scope, importId, reason): Promise<Import>;        // listings unchanged; deletes the temporary file
  latestImports(scope): Promise<{ csv: Import | null; feed: Import | null; processing: Import | null }>;  // marks a processing import older than importStuckMinutes as failed
  getImport(scope, importId): Promise<Import | null>;         // same lazy failed-marking; only kept imports are found
  // No import history (FR-009): commitImport and failImport also delete the previous finished import of the
  // same source and the temporary file, in the same atomic call. There is no import list and no file download.
  // sync records
  latestCountingSync(scope): Promise<SyncRecord | null>;
  recordSync(scope, input: SyncRecordInput): Promise<SyncRecord>;
  // feed settings
  getFeedSettings(scope): Promise<FeedSettings | null>;
  saveFeedSettings(scope, settings: FeedSettingsInput): Promise<FeedSettings>;
}
```

Read-only catalog port (no scope needed, not pharmacy data):

```ts
interface CatalogRepository {
  search(q: string, cursor: string | null, limit: number): Promise<{ items: CatalogProduct[]; next: string | null }>;
  get(catalogId: string): Promise<CatalogProduct | null>;
  getMany(catalogIds: string[]): Promise<Map<string, CatalogProduct>>;
  /** ATOMIC: add, update, discontinue and reactivate in one step, plus the CatalogRefresh row. Refresh and seed only. */
  applyRefresh(products: ReferenceProduct[], run: CatalogRefreshInput): Promise<CatalogRefresh>;
  recordFailedRefresh(run: CatalogRefreshInput): Promise<CatalogRefresh>;
  latestRefresh(): Promise<CatalogRefresh | null>;
}
```

Unscoped additions (admin and system actors, audited per call; `scopeFor` is `system:` only):

```ts
interface UnscopedHandle {   // additions to 001
  scopeFor(pharmacyId: string): Promise<PharmacyScope | null>;          // system:* actors only; refused for admin:*
  listEnabledFeedsDue(now: Date): Promise<FeedSettings[]>;
  listProcessingImportsOlderThan(cutoff: Date): Promise<Import[]>;      // for the failed-import sweep
  listVerifiedPharmaciesWithFreshness(): Promise<{ pharmacy: Pharmacy; lastCountingSyncAt: Date | null; firstVerifiedAt: Date | null }[]>;
  getOwnerAccount(pharmacyId: string): Promise<Account | null>;
}
interface StaleAlertRepository {
  createIfAbsent(a: NewStaleAlert): Promise<{ created: boolean; alert: StaleAlert }>;   // unique (pharmacyId, periodKey) among non-cancelled alerts
  get(id): Promise<StaleAlert | null>;
  update(id, patch): Promise<StaleAlert>;
  cancelPendingFor(pharmacyId): Promise<number>;                         // called by the atomic commit paths
}
```

## Jobs (L3 `logic/scheduler/jobs`, run by the existing `JobRunner`)

| Job (route name) | Interval | Does |
|---|---|---|
| `refresh-catalog` | daily 03:00 UTC; retry 60 min after a failure | Fetch, validate, apply atomically |
| `pull-feeds` | every 15 min | Pull each due enabled feed through the system scope into Feed Import |
| `process-imports` | every 5 min | Start unstarted `processing` imports, fail ones stuck over 10 minutes (deleting their temporary file) |
| `check-stale-data` | every 15 min | Create at most one alert per stale period and queue the email |
| `retry-emails` (001) | every 5 min | Also retries `stale_alert`, subject to its send guard |

`JobDefinition` gains an optional `nextDelayMinutes(summary)` so `refresh-catalog` can schedule its retry
after a failure instead of the next night.