---

description: "Task list for Pharmacy Data Management"
---

# Tasks: Pharmacy Data Management

**Input**: Design documents from `/specs/002-pharmacy-data-management/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/openapi.yaml, contracts/adapter-ports.md, contracts/csv-format.md, quickstart.md

**Tests**: REQUIRED. Constitution Principle VI forbids marking a feature complete without automated tests for input validation, data isolation and access rules, plus degraded-behaviour tests for adapters; Principle VII requires accessibility checks. Within each story, write the tests first and see them fail before implementing.

**Organization**: Tasks are grouped by user story so each story can be implemented and tested independently. **There is no project-setup phase**: the scaffold, layers, auth, access control, mock infrastructure and PWA shell come from feature 001 and are already in `pharmafind-app/`. Phase 1 only adds 002's new folders, seed data and mocks; Phase 2 extends the shared 001 code that every story needs. Stories run in this order: US6 (catalog, which every other story needs), US1, US2, US4 (the other P1 stories), then US3 and US5 (P2).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to (US1 to US6)
- All paths are relative to the repository root. The app is in `pharmafind-app/`.
- **"extends"** names an existing feature 001 file the task changes; **"(new)"** marks a file or folder this feature creates. Every task that touches an existing file names it.
- **"cites"** means the task implements the constraints of those fields exactly as defined in `specs/002-pharmacy-data-management/data-model.md` (written `Entity.field`); do not restate them, follow that file. "Task-specific" notes add to it. 001's rules are in `specs/001-pharmacy-account-verification/data-model.md`.
- Test files named like an existing file ("extends") add cases to it; otherwise they are new.

## Path Conventions

The existing single Next.js project `pharmafind-app/` with layer folders under `pharmafind-app/src/` (L1 `presentation` and `app` pages, L2 `app/api` and `interface`, L3 `logic`, L4 `data`, plus `shared` and `composition`) and tests under `pharmafind-app/tests/`, exactly as in plan.md.

## Layer and Adapter Map (constitution: Development Workflow)

| Path prefix | Layer |
|---|---|
| `src/presentation`, `src/app/**/page.tsx` | L1 Presentation |
| `src/app/api/**/route.ts`, `src/interface` | L2 Interface Management and Security |
| `src/logic` | L3 App Logic (Feed Import, Product Catalog and Listings, Notification, job runner) |
| `src/data/db`, `src/data/storage`, `src/data/adapters` | L4 Data and System Services |
| `src/shared`, `src/composition` | Cross-cutting and wiring (no layer; `composition` is imported only by route handlers and cron routes) |

Adapters used by this feature (research R-04, R-07; `contracts/adapter-ports.md`):

| Adapter (L4) | Mock | Degraded behaviour |
|---|---|---|
| Drug Reference (new) | Fixture catalog in three versions, fault modes | Catalog unchanged, failure recorded, refresh retried after 60 minutes; saves and imports keep validating against the catalog held (FR-032, SC-012) |
| POS Feed Connector (new, one-to-many) | Demo feed addresses generating standard CSV, fault modes | Failed test: feed not enabled. Failed or non-conforming pull: listings unchanged, failure shown on the dashboard (FR-013, FR-015) |
| Email (001, reused) | Outbox at `/demo/mailbox`, fault modes | Stale alert stays pending, retried about every 5 minutes, cancelled if data is updated first (FR-024) |

---

## Phase 1: 002 additions (new folders, seed data and mocks)

**Purpose**: Add what feature 002 needs that does not exist yet: configuration values, the two new mocks with their ports, seed data and the folder skeleton. No project setup.

- [ ] T001 Extend `pharmafind-app/src/shared/config.ts` (`AppConfig`, `defaultConfig`, `loadConfig`) with `feedSecret` (environment variable `FEED_SECRET`, at least 32 characters, test default as for the other secrets), `maxCsvBytes` (4 MB), `maxCsvRows` (10,000), `importInlineRowLimit` (1,000), `importStuckMinutes` (10), `feedMinIntervalMinutes` (15), `feedMaxIntervalMinutes` (1,440), `catalogRetryMinutes` (60), `staleHours` (24); extend `pharmafind-app/.env.example` with `FEED_SECRET`. Cites data-model.md "Additive changes to feature 001" `AppConfig`
- [ ] T002 [P] Extend `pharmafind-app/src/data/adapters/fault-injection.ts`: add `'drug-reference'` and `'pos-feed'` to `AdapterName` and `ADAPTER_NAMES`, and to `all()` and `reset()`. Cites data-model.md "Additive changes to feature 001" `AdapterName / FaultInjector`
- [ ] T003 [P] Create the mock drug-reference data in `pharmafind-app/src/data/adapters/drug-reference/fixtures.ts` (new folder): about 40 `ReferenceProduct` entries in versions 1, 2 and 3 (v2 adds products, changes a presentation and an Rx flag, removes some; v3 removes more), mixing prescription-only and over-the-counter, with look-alike names and different strengths and pack sizes (Principle VIII). Every product already in Pharmafind's standard format; no mapping code. Cites data-model.md `CatalogProduct.catalogId`, `CatalogProduct.brandName`, `CatalogProduct.genericName`, `CatalogProduct.dosageForm`, `CatalogProduct.strength`, `CatalogProduct.packSize`, `CatalogProduct.prescriptionOnly`, `CatalogProduct.generalInfo`. Task-specific: `generalInfo` text is neutral product information, never dosing or clinical advice
- [ ] T004 [P] Create `pharmafind-app/src/data/adapters/drug-reference/port.ts` (new): `ReferenceProduct` and `DrugReferenceAdapter.fetchCatalog(): Promise<AdapterResult<{ products }>>` per `contracts/adapter-ports.md`, following the pattern of `src/data/adapters/geocoding/port.ts` and `AdapterResult` in `src/shared/result.ts`
- [ ] T005 Create `pharmafind-app/src/data/adapters/drug-reference/mock.ts` (new): `MockDrugReferenceAdapter` following `src/data/adapters/geocoding/mock.ts`: serves the fixture version set by `setVersion(1|2|3)`, applies `FaultInjector` mode `drug-reference` (`unavailable` and `slow` map to `unavailable` results, never `no_match`). Depends on T002, T003, T004
- [ ] T006 [P] Create `pharmafind-app/src/data/adapters/pos-feed/port.ts` (new): `FeedConnection`, `PosFeedAdapter.testConnection` and `pullFeed` per `contracts/adapter-ports.md`; every call takes the connection (with `pharmacyId`) so one adapter serves many pharmacies (constitution Principle III); results use `AdapterResult` (`src/shared/result.ts`)
- [ ] T007 Create `pharmafind-app/src/data/adapters/pos-feed/mock.ts` and `pharmafind-app/src/data/adapters/pos-feed/fixtures.ts` (new): demo addresses `https://pos.demo/feeds/<name>` that return standard-format CSV text (`contracts/csv-format.md`) with the connecting pharmacy's `pharmacy_id` and catalog IDs from T003's version 1 fixtures; special addresses return a feed with some bad rows, a wrong-header feed, a credential refusal (`no_match`) and one that never answers (`unavailable`); unknown addresses return `no_match`; fault modes `unavailable` and `slow` apply to all addresses. The mock never parses its own output and never logs the credential. Depends on T002, T003, T006
- [ ] T008 [P] Extend `pharmafind-app/vercel.json` `crons` with `/api/cron/refresh-catalog` (daily 03:00 UTC), `/api/cron/pull-feeds`, `/api/cron/process-imports` and `/api/cron/check-stale-data` (daily on Hobby plans; note the intended 15-minute schedules in `pharmafind-app/README.md` in T112)
- [ ] T009 [P] Create the new folder skeleton with a `.gitkeep` in each (removed when the first real file lands): `pharmafind-app/src/logic/feed-import/`, `src/logic/listings/`, `src/logic/catalog/`, `src/logic/feed/`, `src/logic/freshness/`, `src/app/portal/pharmacy/data/`, `src/app/portal/pharmacy/listings/`, `src/app/portal/pharmacy/imports/`, `src/app/portal/pharmacy/feed/`, `src/app/portal/pharmacy/preview/`, `src/app/portal/pharmacy/catalog/`, `src/app/api/catalog/`, `src/app/api/pharmacy/listings/`, `src/app/api/pharmacy/dashboard/`, `src/app/api/pharmacy/preview/`, `src/app/api/pharmacy/feed/`, `src/app/api/pharmacy/imports/`, `src/app/api/demo/reference/`
- [ ] T010 [P] Create the demo seed data constants in `pharmafind-app/src/data/db/seed-data.ts` (new): which catalog IDs and stock and price (as integer cents) each seeded pharmacy lists, relative ages of sync records, and the seeded feed settings, exactly as in data-model.md "Seed data (demo)": `verified.staff` 8 listings and a recent manual record (fresh); `verified2.staff` 10 listings, an enabled feed at `https://pos.demo/feeds/lakeside` with interval 60, and a last counting update 30 hours old; `pending.staff` 3 listings; none for `rejected.staff` and `new.staff`. Pure data, no logic. Cites data-model.md `Listing.catalogId`, `Listing.stock`, `Listing.priceCents`, `SyncRecord.source`, `SyncRecord.counts`, `FeedSettings.address`, `FeedSettings.intervalMinutes`, `FeedSettings.enabled`
- [ ] T011 Extend `pharmafind-app/tests/unit/data/adapters.test.ts` with tests for the two new mocks: drug reference serves the right fixture per version and gives `unavailable` (never `no_match`) under `unavailable` and `slow`; POS mock is one-to-many (two pharmacies get their own `pharmacy_id`), distinguishes `no_match` from `unavailable`, never exposes the credential in any result, and every special address behaves as T007 describes. Depends on T005, T007

**Checkpoint**: Mocks and seed data exist; nothing is wired yet.

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: Extend the shared 001 code (entities, ports, in-memory database, notifications, scheduler, container, seed) and add the pieces every story shares (exact money, validation, test helpers, rule tests). No user story can start until this phase is complete.

- [ ] T012 [P] Create `pharmafind-app/src/shared/money.ts` (new): `parsePrice(text)` returning integer cents or a typed failure, `formatPrice(cents)` always two decimals, `parseStock(text)`. Strict patterns and bounds exactly as data-model.md "Validation rules"; no `Number`, `parseFloat`, `toFixed` or `Math.round` anywhere in the file. Cites data-model.md `Listing.stock`, `Listing.priceCents`
- [ ] T013 [P] Create `pharmafind-app/tests/unit/shared/money.test.ts` (new, beside `tests/unit/shared/utilities.test.ts`): the price and stock tables of research R-13 (valid and invalid, boundaries 0.01, 99,999.99, 100000, 0, 1,000,000, 1,000,001), a round-trip property test over every price from 0.01 to 99,999.99, and `0.10` and `19.99` formatting (SC-005)
- [ ] T014 [P] Extend `pharmafind-app/src/shared/errors.ts` with the error kinds the new routes need and map them where `src/interface/http/responses.ts` maps errors: `no_pharmacy` (409), `import_in_progress` (409), `catalog_unknown` (404), `product_discontinued` (422); keep the existing envelope
- [ ] T015 Extend `pharmafind-app/src/data/db/entities.ts` with the new entity types `CatalogProduct`, `CatalogRefresh`, `Listing`, `Import` (with the rejection codes), `SyncRecord`, `FeedSettings`, `StaleAlert`, and the additive 001 changes (`NotificationType` + `stale_alert`, `NotificationStatus` + `cancelled`, `Notification.relatedAlertId`, `JobType` + `refresh_catalog`, `pull_feeds`, `process_imports`, `check_stale_data`). Cites data-model.md `CatalogProduct.status`, `CatalogProduct.refreshedAt`, `CatalogRefresh.outcome`, `CatalogRefresh.failureKind`, `Listing.pharmacyId`, `Listing.updatedAt`, `Import.source`, `Import.status`, `Import.outcome`, `Import.fileName`, `Import.rejections`, `Import.storagePath`, `Import.countsAsUpdate`, `Import.rowsAccepted`, `Import.rowsRejected`, `SyncRecord.importId`, `FeedSettings.credentialCipher`, `FeedSettings.credentialLast4`, `FeedSettings.lastTest`, `FeedSettings.lastPull`, `FeedSettings.nextPullAt`, `StaleAlert.periodKey`, `StaleAlert.status`, `StaleAlert.attempts`, `StaleAlert.notificationId`, `StaleAlert.pharmacyId`, `StaleAlert.sentAt`, `SyncRecord.pharmacyId`, `SyncRecord.at`, `FeedSettings.pharmacyId`, and the "Additive changes to feature 001" rows for `NotificationType`, `NotificationStatus`, `Notification` and `JobType`
- [ ] T016 Extend `pharmafind-app/src/data/db/ports.ts` with `PharmacyDataAccess` (every method takes a `PharmacyScope`, no pharmacy ID), `CatalogRepository`, `StaleAlertRepository`, the new `UnscopedHandle` methods (`scopeFor`, `listEnabledFeedsDue`, `listProcessingImportsOlderThan`, `listVerifiedPharmaciesWithFreshness`, `getOwnerAccount`) and the new fields on `Database`, exactly as in `contracts/adapter-ports.md`. `scopeFor` is documented as `system:` actors only. Depends on T015
- [ ] T017 Extend `pharmafind-app/src/data/db/memory/store.ts` with the new tables (catalog products, catalog refreshes, listings, imports, sync records, feed settings, stale alerts) and make `clear()` wipe them. Depends on T015
- [ ] T018 [P] Create `pharmafind-app/src/data/db/memory/catalog-repository.ts` (new): `search` (brand, generic, exact catalog ID, case-insensitive substring, active first, cursor pages of 25), `get`, `getMany`, `applyRefresh` (one atomic step: add, update changed, mark missing `discontinued`, reactivate returning products, write the `CatalogRefresh`, keep the latest 30 runs), `recordFailedRefresh`, `latestRefresh`. Cites data-model.md `CatalogProduct.status`, `CatalogProduct.refreshedAt`, `CatalogRefresh.outcome`, `CatalogRefresh.failureKind`. Depends on T016, T017
- [ ] T019 [P] Create `pharmafind-app/src/data/db/memory/pharmacy-data-access.ts` (new, beside `pharmacy-scoped-access.ts`, same style): scoped listings (`listListings`, `getListing`, `upsertListing` atomic with its optional `SyncRecord`; reports `changed`), `latestCountingSync`, `recordSync`, `getFeedSettings`, `saveFeedSettings`. Every method derives the pharmacy only from the `PharmacyScope`. An upsert or counting sync cancels the pharmacy's pending `StaleAlert` and its outbox notification (status `cancelled`) in the same step. Cites data-model.md `Listing.pharmacyId`, `Listing.catalogId`, `Listing.stock`, `Listing.priceCents`, `Listing.updatedAt`, `SyncRecord.source`, `SyncRecord.counts`, `FeedSettings.enabled`, `FeedSettings.nextPullAt`. Depends on T016, T017
- [ ] T020 [P] Create `pharmafind-app/src/data/db/memory/import-access.ts` (new; the imports half of `PharmacyDataAccess`, composed in T023): `startImport` (compare-and-set: one `processing` CSV import per pharmacy, feed pulls skip it; first marks a `processing` import older than `importStuckMinutes` as `failed`), `commitImport` (ONE atomic step: valid rows to listings, sync record, import result, cancel pending stale alert, delete the previous finished import of the same source, delete the temporary file through `FileStorage`), `failImport` (listings unchanged, temp file deleted, previous import of the source deleted), `latestImports` (`{ csv, feed, processing }` with lazy stuck-to-failed), `getImport` (same lazy rule; only kept imports found). Takes `FileStorage` (`src/data/storage/port.ts`). Cites data-model.md `Import.source`, `Import.status`, `Import.outcome`, `Import.rejections`, `Import.storagePath`, `Import.countsAsUpdate`, `SyncRecord.counts`, `SyncRecord.importId`. Depends on T016, T017
- [ ] T021 [P] Create `pharmafind-app/src/data/db/memory/stale-alert-repository.ts` (new): `createIfAbsent` (unique on `pharmacyId` and `periodKey` among alerts that are not `cancelled`), `get`, `update`, `cancelPendingFor`. Cites data-model.md `StaleAlert.periodKey`, `StaleAlert.status`, `StaleAlert.attempts`, `StaleAlert.notificationId`. Depends on T016, T017
- [ ] T022 Extend `pharmafind-app/src/data/db/memory/unscoped-access.ts` (`MemoryUnscopedAccess`, `UnscopedHandle`): add `scopeFor` (returns a `PharmacyScope` built with `createPharmacyScope` from `src/data/db/ports.ts` for a `system:` actor, writes an `AuditEntry`, refused for `admin:` actors), `listEnabledFeedsDue`, `listProcessingImportsOlderThan`, `listVerifiedPharmaciesWithFreshness` (last counting sync time and first-verification time, the decision time of the first approved registration or resubmission request in 001's request history), `getOwnerAccount`; every call audited like the existing methods. Depends on T016, T017
- [ ] T023 Extend `pharmafind-app/src/data/db/memory/index.ts` (`createMemoryDatabase`): accept the `FileStorage`, create and compose the new repositories (T018 to T021) into `Database` (`dataAccess`, `catalog`, `staleAlerts`), keep `clearAll`. Update the one caller in `pharmafind-app/src/composition/container.ts` in T033. Depends on T018 to T022
- [ ] T024 [P] Extend `pharmafind-app/src/data/db/memory/notification-outbox.ts`: `listPendingDue` ignores `cancelled`; support `cancelled` status and `relatedAlertId`. Cites data-model.md "Additive changes to feature 001" `NotificationStatus`, `Notification`. Depends on T015
- [ ] T025 Extend `pharmafind-app/src/logic/notifications/notification-service.ts` (`NotificationService`): add `queueStaleAlert` (subject and body say the data is out of date and when it was last updated; no clinical content) and a **send guard** registry (`registerGuard(type, guard)`) consulted before every send or retry; a guard returning false cancels the notification (status `cancelled`) instead of sending; `retryPending` skips `cancelled`. Existing security-code and decision-email behaviour unchanged. Cites data-model.md "Additive changes to feature 001" `NotificationService`, `Notification`. Depends on T015, T024
- [ ] T026 [P] Extend `pharmafind-app/src/logic/scheduler/runner.ts` (`JobDefinition`, `JobRunner.runJob`): optional `nextDelayMinutes(summary)` so a job can schedule its next run sooner than `intervalMinutes` after a failed outcome; existing jobs unaffected
- [ ] T027 [P] Extend `pharmafind-app/src/shared/logger.ts` `REDACT_KEYS` with the feed credential field names (for example `credential`, `accessKey`, `cipher`) so they never appear in logs. Cites data-model.md `FeedSettings.credentialCipher`, `FeedSettings.credentialLast4` (task-specific: the last four characters may be logged only as part of nothing; they are not logged)
- [ ] T028 [P] Create `pharmafind-app/src/logic/listings/listing-validation.ts` (new): the one shared validator used by manual saves (US1) and by Feed Import row checks (US2): stock via `parseStock`, price via `parsePrice` (both `src/shared/money.ts`), catalog product must exist and be `active`, with the single exception that a manual save may set stock 0 on an existing listing of a discontinued product (the price is still validated). Returns typed failures that name the field. Cites data-model.md `Listing.stock`, `Listing.priceCents`, `CatalogProduct.status`. Depends on T012
- [ ] T029 [P] Create `pharmafind-app/tests/unit/logic/listing-validation.test.ts` (new): tables for valid and invalid stock and price (research R-13), unknown product, discontinued product refused, stock 0 on an existing discontinued listing allowed (and price still validated), messages name the field. Depends on T028
- [ ] T030 Extend `pharmafind-app/.dependency-cruiser.cjs` with the rules of research R-12: only `src/logic/feed-import/` may import the CSV reader (`csv-format.ts`); only `src/data/db/memory/unscoped-access.ts` and `src/interface/access/guards.ts` may call `createPharmacyScope`; the new repositories are importable only from `src/data/db` and `src/composition`; `logic/feed` and `logic/freshness` depend on ports only
- [ ] T031 Extend `pharmafind-app/tests/architecture/layers.test.ts`: the scope-creation scan allows `unscoped-access.ts` as well as `guards.ts` and nothing else; add a scan that fails on `parseFloat`, `toFixed`, `Math.round` or `Number(` applied to price values in `src/shared/money.ts`, `src/logic/feed-import`, `src/logic/listings` and `src/interface/http` money schemas; add the checks from T030. Depends on T030
- [ ] T032 Extend `pharmafind-app/src/data/db/seed.ts` (`seedDatabase`): use the constants of T010 to insert listings, sync records (ages relative to the `Clock`) and the `verified2.staff` feed settings (enabled, `nextPullAt` due, no credential) through the stores directly; call order leaves catalog seeding to the refresh (T045). Depends on T010, T017
- [ ] T033 Extend `pharmafind-app/src/composition/container.ts` (`Container`, `buildContainer`, `reset`): create the two new mocks with the shared `FaultInjector`, add them (`drugReference`, `posFeed`) and the new database parts to `Container`, pass the `FileStorage` to `createMemoryDatabase`, register no services yet; `reset()` also resets the drug-reference version. Depends on T005, T007, T023, T032
- [ ] T034 [P] Extend `pharmafind-app/tests/helpers/test-container.ts` and `pharmafind-app/tests/helpers/setup.ts`: `FEED_SECRET` test default, small limits for config overrides (`maxCsvRows`, `importInlineRowLimit`), handles for the new mocks. Depends on T033
- [ ] T035 [P] Extend `pharmafind-app/tests/helpers/fixtures.ts`, `pharmafind-app/tests/helpers/scenarios.ts` and `pharmafind-app/tests/helpers/request-builder.ts`: CSV builder (`csvOf(rows, opts)` for valid and malformed files), scenario helpers (`withLoadedCatalog`, `verifiedPharmacyWithListings`, `stalePharmacy`), and a multipart upload request helper. Depends on T033
- [ ] T036 Extend `pharmafind-app/tests/integration/data-layer.test.ts` (new cases): scoped listing, sync, feed and import access cannot reach another pharmacy's rows by any argument; `startImport` allows only one processing CSV import and lets a feed pull through; `commitImport` is all-or-nothing (injected failure leaves listings, sync and previous import untouched), keeps only the latest finished import per source and deletes the temporary file; a stuck import is failed lazily on read and on `startImport`; `applyRefresh` is atomic and never deletes; `scopeFor` works for `system:` and is refused (and audited) for `admin:`; a counting update cancels the pending stale alert and its notification; `createIfAbsent` is unique among non-cancelled alerts only. Depends on T023, T033
- [ ] T037 [P] Create `pharmafind-app/src/presentation/components/DataNav.tsx` (new): text links to Dashboard, Listings, CSV upload, Feed, Preview, Catalog (current page marked in text, not colour); extend `pharmafind-app/src/presentation/forms/PharmacyStatus.tsx` with a link to the dashboard and extend `pharmafind-app/src/presentation/components/SessionNav.tsx` for staff to include "Data"
- [ ] T038 [P] Extend `pharmafind-app/src/presentation/api-client.ts`: multipart upload (`postForm`) and a helper that treats a non-JSON 413 from the platform as the "larger than 4 MB" whole-file rejection; existing JSON calls unchanged
- [ ] T039 [P] Create `pharmafind-app/tests/unit/logic/runner-delay.test.ts` (new): a job whose `nextDelayMinutes` returns 60 is next due in 60 minutes after a failed outcome and at its normal interval after success; jobs without the hook unchanged. Depends on T026

**Checkpoint**: Foundation ready. User story phases can begin (US6 first).

---

## Phase 3: User Story 6 - Catalog loaded from the drug reference (Priority: P1)

**Goal**: Pharmafind holds its own product catalog, refreshed nightly from the drug reference, searchable read-only by staff.

**Independent Test**: Run the refresh against the mock; change the reference version and refresh; make the reference unavailable and refresh; as staff search by name and find a catalog ID; anonymous is asked to log in.

### Tests for User Story 6 (write first)

- [ ] T040 [P] [US6] Create `pharmafind-app/tests/integration/catalog-refresh.test.ts` (new): initial load; v2 adds, changes (presentation and Rx flag) and discontinues, never deletes; a returning product is reactivated; `unavailable`, `slow`, invalid data (duplicate IDs, missing field) and an empty list leave the catalog unchanged, record a failed `CatalogRefresh` and schedule the retry 60 minutes later; a failed refresh never half-applies; existing listings show new presentation and Rx status without any staff action (FR-035); saves still validate while the reference is down (SC-012). Uses the mock adapter and the demo clock
- [ ] T041 [P] [US6] Create `pharmafind-app/tests/contract/catalog.contract.test.ts` (new): `GET /api/catalog` and `/api/catalog/{catalogId}` return 401 anonymous and 403 admin; search by brand, generic name and exact ID; `q` over 120 characters and a malformed `catalogId` rejected; pagination cursor; discontinued products labelled; no write method exists (405); response matches `contracts/openapi.yaml`

### Implementation for User Story 6

- [ ] T042 [US6] Create `pharmafind-app/src/logic/catalog/refresh-service.ts` (new): fetch through `callAdapter` (`src/shared/timeout.ts`), validate the whole response with a zod schema (non-empty, unique `catalogId`, field rules), then one `applyRefresh`; on `unavailable`, `slow` or invalid data call `recordFailedRefresh` and change nothing. Returns a summary for the job. Cites data-model.md `CatalogProduct.catalogId`, `CatalogProduct.brandName`, `CatalogProduct.genericName`, `CatalogProduct.dosageForm`, `CatalogProduct.strength`, `CatalogProduct.packSize`, `CatalogProduct.prescriptionOnly`, `CatalogProduct.generalInfo`, `CatalogProduct.status`, `CatalogProduct.refreshedAt`, `CatalogRefresh.outcome`, `CatalogRefresh.failureKind`. Depends on T018, T033
- [ ] T043 [P] [US6] Create `pharmafind-app/src/logic/catalog/catalog-service.ts` (new): `search(q, cursor)` and `get(catalogId)` for staff, returning the full presentation and a discontinued label; read-only. Cites data-model.md `CatalogProduct.status`. Depends on T018
- [ ] T044 [US6] Create `pharmafind-app/src/logic/scheduler/jobs/refresh-catalog.ts` (new, beside `retry-geocoding.ts`): runs the refresh service and returns a summary that carries the failure so `nextDelayMinutes` (T026) schedules the retry after `catalogRetryMinutes`. Depends on T026, T042
- [ ] T045 [US6] Extend `pharmafind-app/src/composition/container.ts`: create `RefreshService` and `CatalogService`, register the `refresh-catalog` job (daily interval, `nextDelayMinutes` on failure) in the existing `JobRunner` definition list, and make `doSeed` (and so `reset()`) run one real refresh from reference version 1 after `seedDatabase`. Depends on T044
- [ ] T046 [US6] Create `pharmafind-app/src/app/api/catalog/route.ts` and `pharmafind-app/src/app/api/catalog/[catalogId]/route.ts` (new) using `handle` from `src/interface/http/route.ts` and `guards.requireStaff` from `src/interface/access/guards.ts` (administrators get 403 via the existing role check); extend `pharmafind-app/src/interface/http/validate.ts` with the catalog query schema (`q` at most 120 characters, `catalogId` pattern, `cursor`). Depends on T043, T045
- [ ] T047 [P] [US6] Create `pharmafind-app/src/app/api/demo/reference/route.ts` (new, gated by `src/interface/http/demo-guard.ts` like the other demo routes) to switch the mock reference version; extend `pharmafind-app/src/app/api/demo/faults/route.ts` and `pharmafind-app/src/app/api/demo/jobs/run/route.ts` to accept the new adapter names and the four new job names. Depends on T033
- [ ] T048 [US6] Extend `pharmafind-app/src/presentation/forms/DemoControls.tsx` and `pharmafind-app/src/app/demo/page.tsx`: reference version switch (1, 2, 3), fault toggles for Drug Reference and POS feed, the four new jobs in the run list; status text for each, not colour only. Depends on T047
- [ ] T049 [US6] Create `pharmafind-app/src/presentation/forms/CatalogSearch.tsx` and `pharmafind-app/src/app/portal/pharmacy/catalog/page.tsx` (new): search box with a visible label, results as a real table (catalog ID, brand, generic, dosage form, strength, pack size, "Prescription only" or "Over the counter" in text, status in text), empty-result message, no edit controls, uses `src/presentation/api-client.ts`, `DataNav` and the existing `Disclaimer`; not logged in redirects to the login page like other portal pages. Depends on T037, T046
- [ ] T050 [P] [US6] Create `pharmafind-app/tests/e2e/us6-catalog.spec.ts` (new, helpers from `tests/e2e/helpers.ts`): keyboard-only search by brand, by generic name and by catalog ID; switch to reference v2 and run the job from `/demo`; unavailable reference keeps the catalog; anonymous is sent to log in. Depends on T048, T049
- [ ] T051 [P] [US6] Extend `pharmafind-app/tests/a11y/all-pages.spec.ts` with axe checks for the catalog page (results and empty). Depends on T049

**Checkpoint**: Catalog works and is demonstrable. Every other story can validate products.

---

## Phase 4: User Story 1 - Update stock and price by hand (Priority: P1)

**Goal**: Staff add and edit listings by hand with exact validation, and the save counts as an update.

**Independent Test**: As staff, add a listing for a catalog product, edit it, try invalid values, confirm saved values, messages and the refreshed pharmacy-level update time.

### Tests for User Story 1 (write first)

- [ ] T052 [P] [US1] Create `pharmafind-app/tests/integration/listings.test.ts` (new): add and edit save exactly (0.10, 19.99 round trip), confirmation, counting `SyncRecord` of source `manual`; identical values return `changed: false` and write no record; discontinued product refused except stock 0 on an existing listing; unknown product refused; `feedEnabled` true when the pharmacy has an enabled feed; two simultaneous saves of one product leave one coherent value; pending, verified and rejected pharmacies can all save (FR-029). Cites data-model.md `Listing.stock`, `Listing.priceCents`, `SyncRecord.counts`
- [ ] T053 [P] [US1] Create `pharmafind-app/tests/contract/listings.contract.test.ts` (new): `GET /api/pharmacy/listings` and `PUT /api/pharmacy/listings/{catalogId}` validation (every row of the price and stock tables, missing field, extra field such as `pharmacyId` rejected, a JSON number for price rejected with 400), 401 anonymous, 403 admin, 409 `no_pharmacy` for a staff account with no pharmacy, 404 unknown product, 422 discontinued; matches `contracts/openapi.yaml`
- [ ] T054 [P] [US1] Extend `pharmafind-app/tests/contract/isolation.contract.test.ts`: staff A can never read or change staff B's listings (guessing catalog IDs of B's listings returns only A's own data; a client-supplied pharmacy ID is rejected or ignored with no effect); B's data is unchanged
- [ ] T055 [P] [US1] Create `pharmafind-app/tests/e2e/us1-listings.spec.ts` (new): keyboard-only add and edit a listing, error summary names the invalid field, feed warning visible for `verified2.staff`, dashboard-independent confirmation text

### Implementation for User Story 1

- [ ] T056 [P] [US1] Create `pharmafind-app/src/interface/http/listing-schemas.ts` (new, beside `validate.ts`): zod request schema for the manual save (stock and price as strings, `additionalProperties` rejected, a JSON number for price is a 400 with the field named) and for the catalog ID path parameter; request-shape checks only, the business rules stay in L3 (T028). Cites data-model.md `Listing.stock`, `Listing.priceCents`
- [ ] T057 [US1] Create `pharmafind-app/src/logic/listings/listing-service.ts` (new): `list(scope)` joining each listing with its catalog product (presentation and Rx status always from the catalog, FR-035) and `feedEnabled`; `save(scope, catalogId, input)` validating with T028, writing through `PharmacyDataAccess.upsertListing` with a counting manual `SyncRecord` only when the values changed. Cites data-model.md `Listing.pharmacyId`, `Listing.catalogId`, `Listing.stock`, `Listing.priceCents`, `Listing.updatedAt`, `SyncRecord.source`, `SyncRecord.counts`. Depends on T019, T028, T045
- [ ] T058 [US1] Create `pharmafind-app/src/app/api/pharmacy/listings/route.ts` and `pharmafind-app/src/app/api/pharmacy/listings/[catalogId]/route.ts` (new, beside `src/app/api/pharmacy/route.ts`): `handle`, `guards.requireStaff` (409 `no_pharmacy` when `scope` is null), schema from T056, call `ListingService`; no pharmacy ID in path, query or body. Depends on T014, T056, T057
- [ ] T059 [US1] Extend `pharmafind-app/src/composition/container.ts` to create `ListingService` and expose it on `Container`. Depends on T057
- [ ] T060 [US1] Create `pharmafind-app/src/presentation/forms/ListingEditor.tsx` and `pharmafind-app/src/app/portal/pharmacy/listings/page.tsx` (new): product picker (search the catalog through the existing catalog endpoint), listing table with presentation, Rx label and stock and price fields (labels, `useApiForm` from `src/presentation/useApiForm.ts`, `ErrorSummary` and `FormField` from `src/presentation/components`), save confirmation in an `aria-live` region, "discontinued" notice in text, a visible warning when `feedEnabled`, `DataNav`. Depends on T037, T049, T058
- [ ] T061 [P] [US1] Extend `pharmafind-app/tests/a11y/all-pages.spec.ts` with axe checks for the listing editor (empty, valid, error, feed warning). Depends on T060

**Checkpoint**: Manual entry works end to end (MVP together with US6).

---

## Phase 5: User Story 2 - Upload a CSV from the pharmacy's own system (Priority: P1)

**Goal**: Staff upload a standard-format CSV through Feed Import: whole-file checks, per-row checks, atomic save, summary, background processing for large files.

**Independent Test**: Upload a conforming file with bad rows, a non-conforming file, a file for another pharmacy, a file over 1,000 rows, and a second upload while one is processing.

### Tests for User Story 2 (write first)

- [ ] T062 [P] [US2] Create `pharmafind-app/tests/unit/logic/csv-format.test.ts` (new): every whole-file rejection of `contracts/csv-format.md` and research R-02 (not UTF-8 or null byte, BOM, empty, header only, wrong, missing, extra or repeated column, over 10,000 rows, over 4 MB, wrong type), `\n` and `\r\n` accepted, values never trimmed or changed, a quote or comma inside a value gives a wrong cell count
- [ ] T063 [P] [US2] Create `pharmafind-app/tests/integration/feed-import.test.ts` (new): every acceptance scenario 1 to 12 of US2; row rejections with row number, column and reason (bad price, bad stock, unknown ID, discontinued, missing value, wrong cell count, duplicate IDs both rejected); all-invalid file saves nothing and does not count; all-matching file counts as an update; unreported listings unchanged; `pharmacy_id` of another pharmacy rejects the whole file and changes nothing for either; counts of accepted and rejected equal the saved rows; a file at 1,000 rows finishes inline and 1,001 rows runs in the background; the stored file is deleted after finishing or failing and only the latest finished CSV import is kept; commit failure injected before the atomic commit leaves listings untouched and the import `failed` with a re-upload message; an import stuck over 10 minutes is failed when read and when a new upload starts; two simultaneous uploads (one refused); CSV and feed at once (later commit stands). Cites data-model.md `Import.outcome`, `Import.rejections`, `Import.countsAsUpdate`, `Import.storagePath`
- [ ] T064 [P] [US2] Create `pharmafind-app/tests/contract/imports.contract.test.ts` (new): `POST /api/pharmacy/imports` multipart (201 summary, whole-file rejection is 201 `rejected_entirely`, 202 processing, 409 `import_in_progress`, missing file 400, not CSV, 401, 403, 409 `no_pharmacy`), `GET /api/pharmacy/imports/{importId}` (own import, rejected-row pages of 50, another pharmacy's import ID is 404), `GET /api/pharmacy/imports/template`; CSRF origin check as in `tests/contract/csrf.contract.test.ts`; matches `contracts/openapi.yaml`
- [ ] T065 [P] [US2] Create `pharmafind-app/tests/e2e/us2-csv.spec.ts` (new, fixtures under `tests/e2e/fixtures/`): keyboard-only upload with rejected rows and a readable row table; a non-conforming file; the screen's own over-4 MB check shows the whole-file rejection without uploading; a large file shows "processing", leaving and returning to the dashboard shows the summary; second upload refused while processing

### Implementation for User Story 2

- [ ] T066 [P] [US2] Create `pharmafind-app/src/logic/feed-import/csv-format.ts` (new): the strict reader inside Feed Import (research R-02): decode UTF-8 (no BOM), reject null bytes, split lines and cells with no quoting, check the header exactly, count rows, return cell text only; produces whole-file rejection reasons with the codes of `Import.rejections`. No trimming, case change or conversion. Cites data-model.md `Import.rejections`, `Import.fileName`
- [ ] T067 [P] [US2] Create `pharmafind-app/src/logic/feed-import/row-validation.ts` (new): per-row checks using `src/logic/listings/listing-validation.ts` (T028), catalog lookup through `CatalogRepository.getMany`, cell count, required values, duplicate `catalog_id` rejects every row carrying it; each rejection carries row number, column and plain-language reason. Cites data-model.md `Import.rejections`, `Listing.stock`, `Listing.priceCents`, `CatalogProduct.status`. Depends on T028, T066
- [ ] T068 [US2] Create `pharmafind-app/src/logic/feed-import/feed-import-service.ts` (new): `importContent(scope, { source, content, fileName, mode })` per `contracts/adapter-ports.md`: size and type, decode, header, row count, `pharmacy_id` equal to `scope.pharmacyId` (whole-file rejection otherwise), then `startImport`; rows at or under `importInlineRowLimit` (and every `feed` pull) run inline, larger CSV files are stored temporarily via `FileStorage`, recorded `processing`, and returned for background work; whole-file rejections recorded `finished` / `rejected_entirely` with no stored file; sanitize the display file name. Used for both `csv` and `feed` sources (research R-06). Cites data-model.md `Import.source`, `Import.status`, `Import.outcome`, `Import.fileName`, `Import.rejections`, `Import.storagePath`, `Import.countsAsUpdate`, `Import.rowsAccepted`, `Import.rowsRejected`, `Import.pharmacyId`, `Import.startedAt`, `Import.finishedAt`, `Import.sizeBytes`, `Import.totalRows`. Depends on T020, T066, T067, T033
- [ ] T069 [US2] Create `pharmafind-app/src/logic/feed-import/import-processor.ts` (new): `process(scope, importId)` loads the temporary file, validates rows, and does ONE `commitImport` (listings, counting `SyncRecord` source `csv` or `feed`, import result, temp file deleted); on any system failure calls `failImport` with a message that nothing was changed and the file can be uploaded again. Cites data-model.md `Import.status`, `Import.outcome`, `SyncRecord.counts`, `SyncRecord.importId`. Depends on T068
- [ ] T070 [US2] Create `pharmafind-app/src/logic/scheduler/jobs/process-imports.ts` (new, beside `retry-emails.ts`): start any `processing` import that was never started, fail imports `processing` for more than `importStuckMinutes` (deleting their temporary file) using `UnscopedHandle.listProcessingImportsOlderThan` for a `system:process-imports` actor. Depends on T022, T069
- [ ] T071 [P] [US2] Create `pharmafind-app/src/interface/http/csv-upload.ts` (new, beside `validate.ts`): read the multipart body, check only the content type, single file part, extension and declared size against `maxCsvBytes`, return bytes and the original name; no CSV parsing here (that is Feed Import). Cites data-model.md `Import.fileName`
- [ ] T072 [US2] Create `pharmafind-app/src/app/api/pharmacy/imports/route.ts` (POST; `export const maxDuration = 60`; starts the background part with `after()` from `next/server` for 202 responses), `pharmafind-app/src/app/api/pharmacy/imports/[importId]/route.ts` (GET, rejected rows 50 per page) and `pharmafind-app/src/app/api/pharmacy/imports/template/route.ts` (GET, header row only) (new): `handle`, `guards.requireStaff`, 409 mapping from T014; read the Next.js `after` and `maxDuration` guides in `pharmafind-app/node_modules/next/dist/docs/` first. Depends on T014, T068, T069, T071
- [ ] T073 [US2] Extend `pharmafind-app/src/composition/container.ts`: create `FeedImportService` and the import processor, register the `process-imports` job in the `JobRunner` definition list (interval 5 minutes), expose both on `Container`. Depends on T070, T069
- [ ] T074 [P] [US2] Create `pharmafind-app/src/presentation/forms/ImportSummary.tsx` and `pharmafind-app/src/presentation/forms/ImportUpload.tsx` (new): file input with a visible label and instructions, size pre-check against 4 MB (same whole-file message, nothing uploaded), progress by text, summary (accepted, rejected, status in text) with a real table and caption for rejected rows naming row, column and reason, paging, polling every 5 seconds while "processing" with an `aria-live` announcement on completion, failed state text. Uses `postForm` from T038. Cites data-model.md `Import.status`, `Import.outcome`, `Import.rejections`
- [ ] T075 [US2] Create `pharmafind-app/src/app/portal/pharmacy/imports/page.tsx` (new): upload screen with `ImportUpload`, the standard format explained from `contracts/csv-format.md` (columns, limits, example, template link), the pharmacy's ID for the optional `pharmacy_id` column, `DataNav`. Depends on T037, T074
- [ ] T076 [P] [US2] Extend `pharmafind-app/tests/a11y/all-pages.spec.ts` with axe checks for the upload screen (idle, whole-file error, small summary with rejected rows, processing, failed). Depends on T075

**Checkpoint**: CSV import works with background processing and failure handling.

---

## Phase 6: User Story 4 - Dashboard and consumer preview (Priority: P1)

**Goal**: Staff see the last successful update, freshness, the latest feed attempt and latest import summaries, and a preview that matches what consumers will see.

**Independent Test**: Make a manual save and see it as the last update; advance the clock beyond 24 hours and see the warning; open the preview as verified and as pending staff.

### Tests for User Story 4 (write first)

- [ ] T077 [P] [US4] Create `pharmafind-app/tests/integration/dashboard.test.ts` (new): last update time and source for manual, CSV and feed; "Fresh" and "Out of date" at 24 hours exactly and just over; rejected file, no-valid-rows import and failed pull do not move the time; never-updated pharmacy uses first-verification time, including a pharmacy first verified through a resubmission; the latest CSV and feed summaries and a `processing` import shown; one pharmacy-level time shown for every listing; preview shows stock status text, price with two decimals, presentation, Rx label, verified flag; pending pharmacy preview says not visible and why; discontinued listing excluded from the consumer shape and listed separately. Cites data-model.md `SyncRecord.counts`, `Listing.updatedAt`
- [ ] T078 [P] [US4] Create `pharmafind-app/tests/contract/dashboard-preview.contract.test.ts` (new) and extend `pharmafind-app/tests/contract/isolation.contract.test.ts`: `GET /api/pharmacy/dashboard` and `/api/pharmacy/preview` return 401, 403 (admin), 409 `no_pharmacy`; staff of pending, verified and rejected pharmacies get their own data (FR-029); no pharmacy ID accepted; staff A never sees B's data; matches `contracts/openapi.yaml`
- [ ] T079 [P] [US4] Create `pharmafind-app/tests/e2e/us4-dashboard.spec.ts` (new): dashboard after a manual save shows time, source and "Fresh"; advance the demo clock 25 hours and see the text warning; preview as `verified.staff` and as `pending.staff` (not visible, with the reason); keyboard-only flow dashboard to preview

### Implementation for User Story 4

- [ ] T080 [P] [US4] Create `pharmafind-app/src/logic/listings/consumer-view.ts` (new): the one function turning listing + catalog product + the pharmacy's last successful update time + verification status into the consumer shape (stock status text "In stock" or "Out of stock", price with two decimals via `formatPrice`, full presentation, Rx-only label, last-updated time, stale label when over `staleHours`); excludes discontinued products and unverified pharmacies. Feature 003 must reuse it (plan Structure Decision). Cites data-model.md `Listing.stock`, `Listing.priceCents`, `CatalogProduct.prescriptionOnly`, `CatalogProduct.status`. Depends on T012
- [ ] T081 [US4] Create `pharmafind-app/src/logic/freshness/dashboard-service.ts` (new): `dashboard(scope)` (freshness state `fresh`, `out_of_date`, `never_updated_since_verified`, `not_verified`; reference time and source; latest feed attempt from `FeedSettings.lastPull`; latest CSV and feed import summaries and any `processing` import via `latestImports`; the pharmacy ID) and `preview(scope)` (uses `consumer-view.ts`, adds `visibleToConsumers`, `notVisibleReason`, `excluded`). Cites data-model.md `SyncRecord.counts`, `SyncRecord.source`, `FeedSettings.lastPull`, `FeedSettings.enabled`, `Import.status`, `Import.outcome`. Depends on T019, T020, T080
- [ ] T082 [US4] Create `pharmafind-app/src/app/api/pharmacy/dashboard/route.ts` and `pharmafind-app/src/app/api/pharmacy/preview/route.ts` (new): `handle`, `guards.requireStaff`, 409 `no_pharmacy`. Depends on T014, T081
- [ ] T083 [US4] Extend `pharmafind-app/src/composition/container.ts` to create `DashboardService` and expose it. Depends on T081
- [ ] T084 [US4] Create `pharmafind-app/src/presentation/forms/Dashboard.tsx` and `pharmafind-app/src/app/portal/pharmacy/data/page.tsx` (new): last update time and source, "Fresh" or "Out of date" in text with a visible warning, feed attempt "Succeeded" or "Failed" in text, latest CSV and feed summaries (reusing `ImportSummary.tsx` from T074), "Processing" and "Failed" import states with polling and an `aria-live` announcement, `DataNav`. Depends on T037, T074, T082
- [ ] T085 [US4] Create `pharmafind-app/src/presentation/forms/Preview.tsx` and `pharmafind-app/src/app/portal/pharmacy/preview/page.tsx` (new): each listing as a consumer sees it in a real table (name, stock status text, price, presentation, Rx label, the single pharmacy last-updated time, stale label in text), verified status in text, "not visible to consumers yet and why" message, excluded listings with reason, the existing `Disclaimer` component. Depends on T037, T082
- [ ] T086 [P] [US4] Extend `pharmafind-app/tests/a11y/all-pages.spec.ts` with axe checks for the dashboard (fresh, out of date, processing, failed feed) and preview (verified, not verified). Depends on T084, T085

**Checkpoint**: All four P1 stories work independently and together.

---

## Phase 7: User Story 3 - Connect and test an automatic POS feed (Priority: P2)

**Goal**: Staff connect a feed (address, interval, optional key), the connection is tested before enabling, and scheduled pulls go through Feed Import.

**Independent Test**: Connect a working simulated feed, run the pull job, then connect failing ones and see them refused.

### Tests for User Story 3 (write first)

- [ ] T087 [P] [US3] Create `pharmafind-app/tests/unit/logic/feed-credential.test.ts` (new): encrypt and decrypt round trip, random IV per value, tamper detected, a wrong `FEED_SECRET` fails, only the last four characters returned for display, the plain key never appears in any serialized settings. Cites data-model.md `FeedSettings.credentialCipher`, `FeedSettings.credentialLast4`
- [ ] T088 [P] [US3] Create `pharmafind-app/tests/integration/feed-settings.test.ts` (new): passing test enables and schedules; `refused` and `unavailable` and `slow` leave it disabled with different messages (unavailable is not shown as an input error); editing re-tests and a failed re-test leaves the feed disabled; disabling stops pulls; address rules (https only, no embedded credentials, no localhost or private host, 2,048 characters) and interval boundaries 14, 15, 1,440 and 1,441; credential never in API output, logs or error messages; feed settings of two pharmacies are separate. Cites data-model.md `FeedSettings.address`, `FeedSettings.intervalMinutes`, `FeedSettings.enabled`, `FeedSettings.lastTest`, `FeedSettings.nextPullAt`
- [ ] T089 [P] [US3] Create `pharmafind-app/tests/integration/feed-pull.test.ts` (new): the pull job pulls only due enabled feeds; accepted pull updates listings, records a counting `feed` sync even when values match, and the dashboard shows "Succeeded"; the feed overwrites a manually changed product it reports and leaves unreported products alone (US1 scenarios 8 and 9); `unavailable`, `slow`, `no_match`, wrong-format and bad-rows feeds: listings never overwritten by bad data, failure recorded, "Failed" shown, the time does not move; a pull for A never writes B's listings and a feed whose `pharmacy_id` is B's is rejected entirely; the pull uses the same Feed Import path (same rejection codes as a CSV); a feed pull is not blocked by a processing CSV upload. Cites data-model.md `FeedSettings.lastPull`, `Import.source`, `SyncRecord.source`
- [ ] T090 [P] [US3] Create `pharmafind-app/tests/contract/feed.contract.test.ts` (new): `GET`, `PUT` and `DELETE /api/pharmacy/feed` (200 enabled, 422 not enabled with `testOutcome`, 400 validation naming the field, credential omitted keeps the old one and `null` removes it, response never contains the key), 401, 403, 409 `no_pharmacy`, another pharmacy's settings not reachable; matches `contracts/openapi.yaml`
- [ ] T091 [P] [US3] Create `pharmafind-app/tests/e2e/us3-feed.spec.ts` (new): keyboard-only connect with the lakeside demo address, interval error, refusing and never-answering addresses, run the pull job from `/demo`, dashboard shows the feed attempt result, disable the feed

### Implementation for User Story 3

- [ ] T092 [P] [US3] Create `pharmafind-app/src/logic/feed/feed-credential.ts` (new): AES-256-GCM encrypt and decrypt with a key derived from `config.feedSecret` (HKDF), random IV per value, last-four helper. Cites data-model.md `FeedSettings.credentialCipher`, `FeedSettings.credentialLast4`. Depends on T001
- [ ] T093 [US3] Create `pharmafind-app/src/logic/feed/feed-settings-service.ts` (new): `get(scope)` (masked view), `connect(scope, input)` (validates address and interval, tests through `PosFeedAdapter.testConnection` via `callAdapter`, saves enabled only on `ok`, records `lastTest`; a changed address, interval or key re-tests first and a failed re-test leaves the feed disabled), `disable(scope)`. Cites data-model.md `FeedSettings.address`, `FeedSettings.intervalMinutes`, `FeedSettings.credentialCipher`, `FeedSettings.credentialLast4`, `FeedSettings.enabled`, `FeedSettings.lastTest`, `FeedSettings.nextPullAt`. Depends on T019, T092, T033
- [ ] T094 [US3] Create `pharmafind-app/src/logic/feed/feed-puller.ts` (new): for each due enabled feed (`UnscopedHandle.listEnabledFeedsDue` as a `system:pull-feeds` actor), obtain the pharmacy scope with `scopeFor`, decrypt the credential, `pullFeed` through `callAdapter`, then pass the content to `FeedImportService.importContent` with source `feed` (inline, never refused for a processing CSV upload); on `unavailable`, `no_match` or a rejected whole file record a non-counting sync and `lastPull` as `failed` or `non_conforming`; set `nextPullAt`. Cites data-model.md `FeedSettings.lastPull`, `FeedSettings.nextPullAt`, `Import.source`, `SyncRecord.counts`. Depends on T022, T068, T093
- [ ] T095 [US3] Create `pharmafind-app/src/logic/scheduler/jobs/pull-feeds.ts` (new, beside `retry-geocoding.ts`) running the puller; extend `pharmafind-app/src/composition/container.ts` to create the services, expose them and register the `pull-feeds` job (interval 15 minutes) in the `JobRunner` list. Depends on T094
- [ ] T096 [US3] Create `pharmafind-app/src/app/api/pharmacy/feed/route.ts` (new; `GET`, `PUT`, `DELETE`): `handle`, `guards.requireStaff`, request schema in `pharmafind-app/src/interface/http/validate.ts` (address string at most 2,048, interval integer, optional credential string at most 256 or null); the response never contains the key. Depends on T014, T093
- [ ] T097 [US3] Create `pharmafind-app/src/presentation/forms/FeedSetup.tsx` and `pharmafind-app/src/app/portal/pharmacy/feed/page.tsx` (new): address, interval and access-key fields with labels and help text, the stored key shown only as a mask and last four characters, test result in text ("Connected", "The feed refused the connection", "The feed could not be reached"), disable control, latest pull result in text, `DataNav`. Depends on T037, T096
- [ ] T098 [P] [US3] Extend `pharmafind-app/tests/a11y/all-pages.spec.ts` with axe checks for the feed screen (not configured, connected, failed test, error summary). Depends on T097

**Checkpoint**: Feed works end to end; the dashboard shows its result.

---

## Phase 8: User Story 5 - Stale-data alert email (Priority: P2)

**Goal**: A verified pharmacy whose data goes stale gets one email per stale period, retried while the email service is down and cancelled if the data is updated.

**Independent Test**: Advance the demo clock past 24 hours, run the stale check once and again, fail and recover the email service, update the data and let it go stale again.

### Tests for User Story 5 (write first)

- [ ] T099 [P] [US5] Create `pharmafind-app/tests/integration/stale-alerts.test.ts` (new): exactly one alert per stale period under repeated and overlapping checks; none at exactly 24 hours, one just over; a new alert only after a counting update and a new stale period; email `unavailable` keeps the alert pending, retried by `retry-emails` and delivered once after recovery; a counting update cancels a pending alert and its outbox notification; the send guard cancels when the pharmacy is no longer verified or the data is no longer stale; a cancelled alert does not block a new one for the same period after re-verification; pending, rejected and unverified pharmacies get none; never-updated pharmacy measured from first verification; several stale pharmacies each alert only their own owner; alert text says the data is out of date and when it was last updated and contains no clinical content. Cites data-model.md `StaleAlert.periodKey`, `StaleAlert.status`, `StaleAlert.attempts`, `StaleAlert.notificationId`
- [ ] T100 [P] [US5] Create `pharmafind-app/tests/contract/cron.contract.test.ts` (new, beside `tests/contract/csrf.contract.test.ts`): `GET /api/cron/{job}` for the four new jobs requires the bearer `CRON_SECRET` (401 otherwise), unknown job 404, result shape; `check-stale-data` and `retry-emails` run through it
- [ ] T101 [P] [US5] Create `pharmafind-app/tests/e2e/us5-stale-alert.spec.ts` (new): with the seeded stale pharmacy run the stale check from `/demo`, see exactly one email in `/demo/mailbox`, run again and see none; fail the email service, run, recover, advance 6 minutes, run `retry-emails` and see it delivered once

### Implementation for User Story 5

- [ ] T102 [US5] Create `pharmafind-app/src/logic/freshness/stale-alert-service.ts` (new): `checkAll()` using `UnscopedHandle.listVerifiedPharmaciesWithFreshness` as a `system:check-stale-data` actor; for each verified pharmacy whose reference time is more than `staleHours` old, `createIfAbsent` an alert keyed by the reference time and queue `queueStaleAlert` to the owner returned by `getOwnerAccount`; and the `stale_alert` send guard (alert still `pending`, pharmacy still verified, data still stale). Cites data-model.md `StaleAlert.periodKey`, `StaleAlert.status`, `StaleAlert.attempts`, `StaleAlert.notificationId`. Depends on T021, T022, T025
- [ ] T103 [US5] Create `pharmafind-app/src/logic/scheduler/jobs/check-stale-data.ts` (new, beside `retry-emails.ts`) running `checkAll`; extend `pharmafind-app/src/composition/container.ts` to create `StaleAlertService`, register the guard with `NotificationService.registerGuard('stale_alert', …)`, and register the `check-stale-data` job (interval 15 minutes) in the `JobRunner` list. Depends on T102

**Checkpoint**: All six stories work independently and together.

---

## Phase 9: Polish and cross-cutting concerns

- [ ] T104 [P] Extend `pharmafind-app/tests/architecture/route-guards.test.ts`: every new route handler under `src/app/api/catalog` and `src/app/api/pharmacy/{listings,dashboard,preview,feed,imports}` uses `guards.requireStaff`, none reads a pharmacy ID from the path, query or body, and the demo and cron routes keep their gates
- [ ] T105 [P] Extend `pharmafind-app/tests/integration/log-redaction.test.ts`: a feed credential (set, tested, pulled, failed) never appears in log output, error messages, import summaries or API responses
- [ ] T106 [P] Create `pharmafind-app/tests/integration/import-performance.test.ts` (new): a 1,000-row file is processed inline well inside one minute (SC-002) and a 10,000-row file is acknowledged as received within 10 seconds and finished within 5 minutes using the real processor and mock storage
- [ ] T107 [P] Extend `pharmafind-app/tests/a11y/all-pages.spec.ts`: one run over every new page checking keyboard focus order and that every state label (Fresh, Out of date, Processing, Failed, Accepted, Rejected, Discontinued) is present as text; extend `pharmafind-app/tests/unit/a11y/contrast.test.ts` if any new colour token is added to `pharmafind-app/src/app/globals.css`
- [ ] T108 [P] Extend `pharmafind-app/docs/accessibility-checklist.md` with the rows for the six new screens (screen reader on the upload summary and rejected-row table, 200 percent zoom and 320 px reflow of tables, target size, text states), as in research R-11
- [ ] T109 [P] Extend `pharmafind-app/src/presentation/components/StatusText.tsx` (and its callers added in this feature) so Fresh, Out of date, Processing, Failed, Accepted, Rejected and Discontinued share one text-first component, if the listed states are not already covered by it
- [ ] T110 Remove every `.gitkeep` left in the folders from T009 that now hold files, and confirm no empty placeholder folder remains
- [ ] T111 Update `specs/002-pharmacy-data-management/quickstart.md` if any command, route or demo control differs from what was built
- [ ] T112 Update `pharmafind-app/README.md`: new demo data (catalog, feed, stale pharmacy), `FEED_SECRET`, the four new demo job names, the intended 15-minute schedules versus daily Vercel Hobby cron, the 4 MB CSV limit and the `maxDuration = 60` note for large uploads
- [ ] T113 Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e` and `npm audit` in `pharmafind-app/`; fix every failure; record the results in `specs/002-pharmacy-data-management/checklists/constitution-review.md` (new) together with a PASS or FAIL line per constitution principle I to VIII and the open items (manual accessibility pass, unmeasured SC timings)
- [ ] T114 Walk through every scenario of `specs/002-pharmacy-data-management/quickstart.md` in dev mode with the values from `.env.example` plus `FEED_SECRET`, and note any difference in the constitution review file

---

## Dependencies and execution order

### Phase dependencies

- **Phase 1** (T001 to T011): no dependencies beyond feature 001; can start at once.
- **Phase 2** (T012 to T039): depends on Phase 1 where noted; **blocks every story**.
- **Stories** (Phases 3 to 8): all depend on Phase 2. US6 (catalog) comes first because US1, US2, US3 and US4 validate against the catalog. After US6: US1, US2 and US4 can proceed in parallel (US4's dashboard reuses `ImportSummary.tsx` from US2, T074, so build T074 first or stub it), then US3 and US5 (both P2).
- **Phase 9**: after the stories it checks.

### Story dependencies

- **US6** needs Phase 2 only.
- **US1** needs US6 (catalog) and Phase 2.
- **US2** needs US6 and Phase 2; reuses T028 from Phase 2.
- **US4** needs US6; its dashboard shows US2 and US3 data when present and works without them.
- **US3** needs US2's Feed Import (T068) and US4's dashboard to show results.
- **US5** needs US4's freshness rule (reference time) in `listVerifiedPharmaciesWithFreshness` (T022) and Phase 2's notification changes.

### Within each story

Tests first (they must fail), then validators and services, then routes, then wiring in `src/composition/container.ts`, then screens, then accessibility checks.

### Parallel opportunities

- Phase 1: T002, T003, T004, T006, T008, T009, T010 together; then T005 and T007.
- Phase 2: T012, T013, T014, T024, T026, T027 together; T018 to T021 together after T016 and T017; T034, T035, T037, T038, T039 together.
- Each story's test tasks (marked [P]) can be written together; models and services in different files can proceed in parallel.

### Parallel example: User Story 2 tests

```text
T062 csv-format unit test        T063 feed-import integration test
T064 imports contract test       T065 us2-csv e2e test
```

---

## Implementation strategy

### MVP first

1. Phase 1 and Phase 2.
2. Phase 3 (US6) and Phase 4 (US1): a catalog and manual entry, the minimum viable data path. Stop and validate with quickstart scenarios 1 and 6.
3. Add US4 for the dashboard and preview (scenario 4), then US2 for CSV (scenario 2).

### Incremental delivery

US6 → US1 → US4 → US2 → US3 → US5. Each story is demonstrable on its own through `/demo` (clock, faults, run jobs, reference version). Re-run `npm test` and the Playwright suite after each story; do not mark a story complete until its tests (input validation, isolation, access rules, degraded behaviour) and its axe checks pass (constitution Principles VI and VII).

### Notes

- Do not create a new project, change the stack or add a runtime dependency.
- Feature 003 must reuse `src/logic/listings/consumer-view.ts` and `CatalogRepository`, and its tasks must still remove the interim `src/app/(consumer)/pharmacies/page.tsx`.
- A task is complete only when its tests pass; commit after each task or logical group.
