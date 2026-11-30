# Data Model: Pharmacy Data Management

Builds on [001's data model](../001-pharmacy-account-verification/data-model.md). Account, Pharmacy,
Notification, ScheduledJob, AuditEntry and the stored-file port are **referenced, not redefined**; the only
changes to them are listed under "Additive changes to feature 001". Layer ownership follows the baseline
class diagram: Product Catalog, Listing, Import, Sync Record, Feed Settings and Stale Alert are L3
entities persisted through L4 repository ports. Storage is the in-memory mock (001 R-02). Times are UTC
instants from the shared `Clock`; IDs are opaque random strings. **Prices are integer cents** (R-03); the
API and CSV carry decimal strings.

## Entities

### CatalogProduct (L3)

| Field | Type | Rules |
|---|---|---|
| catalogId | string | Primary key, `PF-` + 6 digits; assigned by the drug reference, never by staff |
| brandName | string | 1 to 120 characters |
| genericName | string | 1 to 120 characters |
| dosageForm | string | For example "tablet"; 1 to 60 characters |
| strength | string | For example "500 mg"; 1 to 60 characters |
| packSize | string | For example "30 tablets"; 1 to 60 characters |
| prescriptionOnly | boolean | |
| generalInfo | string | Informational text, at most 2,000 characters; never clinical advice (Principle VIII) |
| status | `active` \| `discontinued` | Missing from the reference → `discontinued` (never deleted); returning → `active` |
| refreshedAt | instant | Last refresh that confirmed or changed the product |

Each product is one exact presentation: a different strength or pack size is a different `catalogId`.
Read-only to staff; written only by the refresh (an L4 write used by the catalog refresh and the seed).

### CatalogRefresh (L3)

`id`, `startedAt`, `finishedAt`, `outcome` (`succeeded` \| `failed`), `added`, `updated`, `discontinued`
(counts, zero on failure), `failureKind` (`unavailable` \| `invalid_data` \| null). Latest 30 kept.

### Listing (L3, pharmacy-owned)

| Field | Type | Rules |
|---|---|---|
| id | string | |
| pharmacyId | string | FK to Pharmacy (001); set from the scope only |
| catalogId | string | FK to CatalogProduct; unique together with `pharmacyId` |
| stock | integer | 0 to 1,000,000; 0 means out of stock |
| priceCents | integer | 1 to 9,999,999 (0.01 to 99,999.99); exact, no floats |
| updatedAt | instant | Record of the last change; **not used for freshness** (FR-019a) |

A listing stores no presentation or Rx fields: they are read from the catalog at every read (FR-035).
Removing a listing = stock 0 (assumption); a manual save may set stock 0 on a listing whose product is `discontinued`, so staff can remove it. A listing whose product is `discontinued` stays visible to its
staff with a "discontinued" notice and is excluded from the consumer view.

### Import (L3, pharmacy-owned)

One CSV upload or one feed pull.

| Field | Type | Rules |
|---|---|---|
| id | string | |
| pharmacyId | string | From the scope |
| source | `csv` \| `feed` | |
| startedAt, finishedAt | instant, instant \| null | `finishedAt` null while processing |
| status | `processing` \| `finished` \| `failed` | `failed` = system problem; nothing was changed (R-05) |
| outcome | `rejected_entirely` \| `accepted_with_rejections` \| `accepted_fully` \| null | Null until finished. `rejected_entirely` covers a non-conforming file, a file with no valid rows and a failed feed pull |
| fileName | string \| null | Sanitized display name (CSV); null for a feed pull |
| sizeBytes, totalRows | integer | |
| rowsAccepted, rowsRejected | integer | Accepted rows that matched existing values count as accepted |
| rejections | list of `{ row, field, reason, code }` | One per rejected row; whole-file rejections carry a single entry with `row` 0 and the file-level reason. Codes below |
| storagePath | string \| null | Temporary location of an uploaded CSV in File Storage while it is processed in the background; the file is deleted as soon as the import finishes or fails (FR-009); null otherwise and always null for feed pulls |
| countsAsUpdate | boolean | True when at least one valid row was accepted (FR-019) |
| createdAt | instant | |

Rejection codes: `file_unreadable`, `file_type`, `file_too_large`, `file_empty`, `header_invalid`,
`too_many_rows`, `pharmacy_mismatch`, `column_count`, `missing_field`, `bad_price`, `bad_stock`,
`bad_catalog_id`, `unknown_product`, `discontinued_product`, `duplicate_in_file`, `feed_unavailable`,
`feed_refused`. No import history is kept (FR-009): per pharmacy, only the latest finished CSV import and the latest finished feed import are kept, plus a CSV import still processing. When an import finishes or fails, the previous finished import of the same source and its rejections are deleted (R-01).

### SyncRecord (L3, pharmacy-owned)

| Field | Type | Rules |
|---|---|---|
| id | string | |
| pharmacyId | string | From the scope |
| source | `manual` \| `csv` \| `feed` | |
| at | instant | |
| counts | boolean | True for: a manual save that changed data; a CSV or feed import with at least one valid row (even if no value changed). False for rejected or failed imports and pulls. A manual save that changes nothing writes no record |
| importId | string \| null | The import, for `csv` and `feed` |

**Last successful update** = `at` of the latest record with `counts = true`; if none, the first-verification
time (decision time of the first approved registration or resubmission request in 001's request history). This one time is
the only "last updated" shown for any of the pharmacy's listings (FR-019a). Every counting record also
cancels the pharmacy's pending stale alert.

### FeedSettings (L3, pharmacy-owned; at most one per pharmacy)

| Field | Type | Rules |
|---|---|---|
| pharmacyId | string | Primary key, from the scope |
| address | string | `https://` URL, at most 2,048 characters, no embedded credentials, no `localhost` or private-network host |
| intervalMinutes | integer | 15 to 1,440 |
| credentialCipher, credentialLast4 | string \| null | Encrypted access key (AES-256-GCM, key from `FEED_SECRET`) and its last four characters for display; the plain key is never stored, returned or logged |
| enabled | boolean | True only after a passing connection test with the current settings |
| lastTest | `{ at, outcome: passed \| refused \| unavailable }` \| null | |
| lastPull | `{ at, outcome: succeeded \| failed \| non_conforming, importId }` \| null | Shown on the dashboard (FR-020) |
| nextPullAt | instant \| null | Null while disabled |
| updatedAt | instant | |

Changing the address, interval or key re-runs the connection test before the feed is enabled with the new
settings; if the test fails the feed is left disabled (nothing half-applied).

### StaleAlert (L3)

| Field | Type | Rules |
|---|---|---|
| id | string | |
| pharmacyId | string | |
| periodKey | string | The instant of the reference time of the stale period (last counting update, or first verification). **Unique with `pharmacyId` among alerts that are not `cancelled`**, so one alert per stale period |
| status | `pending` \| `sent` \| `cancelled` | Cancelled when a counting update arrives first, or the pharmacy is no longer verified (a cancelled alert does not block a new one for the same period) |
| attempts | integer | Send attempts so far |
| notificationId | string \| null | The queued email in 001's outbox |
| createdAt, sentAt | instant, instant \| null | |

## Relationships

- Pharmacy (001) 1 — * Listing; CatalogProduct 1 — * Listing (unique per pharmacy and product)
- Pharmacy 1 — * Import; Import 1 — 0..1 SyncRecord; Pharmacy 1 — * SyncRecord
- Pharmacy 1 — 0..1 FeedSettings
- Pharmacy 1 — * StaleAlert (one per stale period); StaleAlert 1 — 0..1 Notification (001 outbox)
- CatalogRefresh is independent (system-owned); CatalogProduct rows are system-owned (not pharmacy data).

## State transitions

Import: `processing` → `finished` (with an outcome) or `failed`. A file rejected whole is recorded directly
as `finished` / `rejected_entirely`. An import `processing` for more than 10 minutes becomes `failed` (by the job, or at once when it is read or a new upload starts).
At most one CSV import per pharmacy is `processing` at a time (feed pulls are not limited by this rule).

CatalogProduct: `active` ⇄ `discontinued` (only by the refresh).

FeedSettings: `(none)` → `disabled` (failed first test) or `enabled` (passed test) ⇄ `disabled` (staff);
an edit re-tests before `enabled`.

StaleAlert: `pending` → `sent`, or `pending` → `cancelled`. A pending alert whose email fails stays
`pending` and is retried about every 5 minutes.

## Validation rules (from the spec)

- Manual save and every CSV or feed row: catalog product exists and is `active` (a manual save may also set stock 0 on an existing listing of a discontinued product); `stock` matches
  `^(0|[1-9][0-9]{0,6})$` and is at most 1,000,000; `price` matches `^(0|[1-9][0-9]{0,4})(\.[0-9]{1,2})?$`
  and is greater than zero (FR-002, FR-006). One shared validator is used by both paths.
- CSV file: UTF-8, at most 4 MB, header exactly `catalog_id`, `stock`, `price` (and optionally
  `pharmacy_id`), at least one and at most 10,000 data rows, every `pharmacy_id` equal to the scope's
  pharmacy (FR-005, FR-011). Any failure rejects the whole file. Row failures reject only that row.
- A `catalog_id` repeated in a file rejects every row carrying it (edge cases).
- Feed settings: address and interval rules above; a connection test must pass before `enabled` (FR-013).
- Catalog refresh response: non-empty, unique `catalogId`s, field rules above; otherwise the whole refresh
  fails and the catalog is untouched (FR-032).

## Additive changes to feature 001

| 001 item | Change |
|---|---|
| `NotificationType` | Add `stale_alert` |
| `NotificationStatus` | Add `cancelled` |
| `Notification` | Add `relatedAlertId: string \| null` (set for `stale_alert`) |
| `NotificationService` | Add `queueStaleAlert`, and a **send guard** hook per notification type consulted before each send or retry; `stale_alert` guard: alert still `pending`, pharmacy still verified, data still stale |
| `JobType` | Add `refresh_catalog`, `pull_feeds`, `process_imports`, `check_stale_data` |
| `AdapterName` / `FaultInjector` | Add `drug-reference` and `pos-feed` |
| `UnscopedHandle` | Add `scopeFor(pharmacyId)` (system actors only, audited) and read methods for the stale check and the feed puller |
| `AppConfig` | Add `feedSecret`, `maxCsvBytes` (4 MB), `maxCsvRows` (10,000), `importInlineRowLimit` (1,000), `importStuckMinutes` (10), `feedMinIntervalMinutes` (15), `feedMaxIntervalMinutes` (1,440), `catalogRetryMinutes` (60), `staleHours` (24) |
| Logger redaction | Add the feed credential field names |

## Seed data (demo)

- Catalog: loaded by a real refresh from reference v1 (about 40 products, a mix of Rx-only and over-the-counter, with look-alike names and different strengths and pack sizes to exercise Principle VIII).
- `verified.staff`: listings for 8 products and a recent manual-save sync record (fresh).
- `verified2.staff`: listings for 10 products, an enabled feed (`https://pos.demo/feeds/lakeside`), and a last counting update 30 hours old (stale, no alert yet, so running the stale check sends one).
- `pending.staff`: 3 listings (shows that a pending pharmacy can manage data and sees the "not visible to consumers" preview note).
- `rejected.staff` and `new.staff`: no listings.