# Phase 0 Research: Pharmacy Data Management

All items from the Technical Context are resolved; no `NEEDS CLARIFICATION` remains. This feature extends
the app built for feature 001 ([plan](../001-pharmacy-account-verification/plan.md),
[research](../001-pharmacy-account-verification/research.md)); decisions made there (layers, mock
database, sessions, ports, jobs, demo gating) are reused and not repeated.

## R-01: Planning values the spec left open

- **Decision**:
  - CSV and feed payload size: **4 MB** (Vercel body limit about 4.5 MB; 001 R-07 flagged this).
  - Row limit: **10,000 data rows** per file or pull.
  - Feed pull interval range: **15 minutes to 24 hours**, in whole minutes (default 60).
  - "Small" file (summary on the upload screen): **at most 1,000 data rows**; larger files are processed in the background and shown as "processing" (R-05).
  - Stock: whole number 0 to 1,000,000. Price: greater than 0.00 and at most 99,999.99 (USD, two decimals).
  - Retention: **no import history and no file copies** (FR-009, clarification 2026-11-30). Per pharmacy only the latest finished CSV import and the latest finished feed import keep their summary; when an import finishes or fails, the previous one of the same source is deleted in the same atomic call. A large CSV is held in File Storage only while it is processed and deleted when its import finishes or fails. Catalog refresh history keeps the latest 30 runs.
  - Nightly catalog refresh at **03:00 UTC**; a failed refresh is retried after **60 minutes**.
  - Stale check every **15 minutes**; failed alert email retried every **5 minutes** (001's email retry job).
  - An import left "processing" for more than **10 minutes** is marked "failed" (R-05).
  - Upper bounds (stock, price, rows) are ordinary input limits, so a typo such as an extra digit is refused with a message rather than saved.
- **Rationale**: Each value is derived from the spec's examples and success criteria (SC-002, SC-007) and from platform limits. All are configuration values (`config.ts`), so tests can use small ones.
- **Alternatives**: A 5 MB file limit (rejected: above Vercel's body limit); time-based small/large decision (rejected: not testable; a row count is deterministic and the spec leaves the threshold to planning).

## R-02: Standard CSV format and the "no parsing or normalization layer" rule

- **Decision**: One fixed format, documented in [contracts/csv-format.md](./contracts/csv-format.md) and shown in the portal with a downloadable template:
  - UTF-8 text, a header row, one product per line, comma separators, `\n` or `\r\n` line ends. Columns `catalog_id`, `stock`, `price` are required and `pharmacy_id` is optional; the header must match these names exactly (lower case, any order, no extras).
  - No quoting or escaping exists in the format. A field containing a quote or comma makes the column count wrong, so that row is rejected.
  - Values are used exactly as written: no trimming, no case change, no thousands separators, no currency symbols, no locale rules, no rounding. Anything else is a reason to reject.
  - The "reader" that splits lines and cells is part of Feed Import's file-conformance check; it produces cell text and nothing else. It is not a translation layer and there is no mapping from other formats.
- **Whole-file rejection** (nothing saved, nothing counted): not UTF-8 or contains a null byte, not `.csv`/`text/csv` type, larger than 4 MB, empty, no data rows, header wrong or missing columns, more than 10,000 data rows, or any row's `pharmacy_id` different from the logged-in pharmacy (FR-011). A byte-order mark is not accepted (it makes the first header name wrong); the format page tells staff to save as plain "CSV UTF-8 without BOM" or "CSV (comma delimited)". This keeps the rule "reject, never fix" simple to state and test.
- **Row rejection** (row saved nowhere, listed with its row number and reason): wrong cell count, empty required field, `catalog_id` not matching the ID shape or not in the catalog, discontinued product, `stock` or `price` not matching the strict patterns (R-03), and a `catalog_id` appearing more than once (all its rows rejected).
- **Rationale**: Spec FR-005, FR-006, edge cases, and the team rule that only Feed Import validates and nothing is normalized.
- **Alternatives**: A CSV library with quoting and lenient parsing (rejected: it would silently accept inputs the spec says to reject, and adds a dependency); accepting Excel BOM and semicolons (rejected: that is normalization).

## R-03: Exact prices and stock (Principle V)

- **Decision**: A shared `Money` module in `src/shared/money.ts`: `parsePrice(text)` accepts only `^(0|[1-9][0-9]{0,4})(\.[0-9]{1,2})?$`, greater than zero, and returns **integer cents**; `formatPrice(cents)` always prints two decimals (`12.50`). Stock accepts only `^(0|[1-9][0-9]{0,6})$` up to 1,000,000. Prices travel as decimal strings in the API and CSV (`"19.99"`), are stored and compared as integer cents, and are never passed through `Number`, `parseFloat`, `toFixed`, `Math.round` or JSON numbers. The API rejects a JSON number where a price string is expected. Comparison and sorting (003) use cents.
- **Guard**: an architecture test scans price-handling source (`src/shared/money.ts`, `src/logic/feed-import`, `src/logic/listings`, `src/interface/http` money schemas) for `parseFloat`, `toFixed`, `Math.round`, `Number(` on price values and fails on any hit. Property tests round-trip every price from 0.01 to 99,999.99 and a table covers the boundaries.
- **Rationale**: Principle V and SC-005 (0.10 and 19.99 must be exact). Integer cents is lossless and keeps database-style comparison simple.
- **Alternatives**: A decimal library (new dependency for no gain at two decimals); strings stored as-is (harder to compare and sort).
- **Accepted behaviour**: `0.5` and `5` are valid (no trailing zeros required); `05.00`, `5.`, `.5`, `5.000`, `1,000.00`, `$5`, `1e3`, ` 5` are rejected. Display always shows two decimals.

## R-04: Drug Reference adapter and the nightly catalog refresh

- **Decision**: `DrugReferenceAdapter.fetchCatalog()` returns `AdapterResult<{ products: ReferenceProduct[] }>` where each product already carries Pharmafind's catalog ID and fields (catalog ID, brand name, generic name, dosage form, strength, pack size, prescription-only flag, general information). The mock holds a fixture of about 40 products in three versions (v1 initial; v2 adds, changes a presentation and an Rx flag, and removes products; v3 removes more) selectable from a demo control, so new, changed and discontinued handling can be shown. Fault modes `unavailable` and `slow` as in 001.
  - The refresh (`logic/catalog/refresh-service.ts`) validates the whole response with a `zod` schema (unique catalog IDs, field lengths, boolean Rx flag, non-empty list). Invalid data, an empty list, or any adapter failure makes the refresh **fail as a whole**: the catalog is untouched, a `CatalogRefresh` row records the failure, and the job is rescheduled 60 minutes later (FR-032).
  - A valid response is applied in **one atomic repository call**: add new IDs, update changed ones, mark IDs missing from the response `discontinued` (never deleted), and reactivate a discontinued ID that returns. A partial refresh is impossible by construction.
  - Staff and Feed Import read the catalog held locally, so manual saves and imports keep validating while the reference is down (SC-012).
  - Catalog ID shape: `PF-` plus six digits.
- **Rationale**: FR-030 to FR-034, Principle IV ("previously cached product data is used"), and the "no normalization" rule: reference data is validated, not mapped.
- **Alternatives**: Row-by-row updates (could leave a partial catalog); deleting missing products (breaks listings); treating an empty response as "everything discontinued" (a broken source could wipe the catalog).

## R-05: Large CSV files, background processing and failure handling

- **Decision**:
  - **Synchronous, cheap checks first** (route, size and type) then Feed Import's whole-file checks (format, header, row count, `pharmacy_id`). Whole-file rejection is therefore always immediate and creates no processing state.
  - **Files above the platform body limit**: Vercel stops a request body over about 4.5 MB before it reaches the app, so the server cannot give its own 4 MB message for those. The upload screen therefore checks the chosen file's size before sending (early feedback only; the server's 4 MB check stays authoritative) and shows the same "larger than 4 MB" whole-file rejection message without uploading. If a platform 413 response (not JSON) still comes back, the screen shows that same message. No import record is created in either case and nothing is saved.
  - **At most 1,000 rows**: row validation and saving run in the same request; the response carries the summary (HTTP 201).
  - **More than 1,000 rows**: the route stores the file temporarily, creates an `Import` with status `processing`, returns 202 with the import ID, and starts the work with `after()` from `next/server` (runs after the response, within the route's `maxDuration`, set to 60 seconds; the cost on the Vercel plan in use should be checked at deploy). The dashboard and upload screen poll `GET /api/pharmacy/imports/{id}` every 5 seconds and announce completion.
  - **Safety net**: the `process-imports` job (cron and demo "run jobs") starts any `processing` import that has not started, and marks an import that has been `processing` for more than 10 minutes as `failed` (FR-008c), which frees the one-upload-at-a-time lock. The same 10-minute rule is also applied lazily: whenever a `processing` import is read (dashboard, import list, import detail) or a new CSV upload starts, one that has been `processing` for more than 10 minutes is marked `failed` at that moment, so the lock is never held longer even when the cron job runs only daily.
  - **No half-updated listings**: all valid rows, the sync record and the import result are committed in **one atomic repository call**. A failure before that commit leaves listings exactly as they were, and the import is shown as "failed" with a message that nothing was changed and the file can be uploaded again. This is a stronger form of FR-008c ("MUST NOT leave listings half-updated without saying so").
  - **One at a time**: creating a **CSV** import of status `processing` is a compare-and-set against any other processing CSV import of the pharmacy; a second upload gets HTTP 409 with the "wait for the first to finish" message (FR-008b). Small files finish inside their request, so they briefly hold the same lock. Feed pulls neither take nor wait for this lock (FR-008b covers CSV uploads only), so a CSV upload and a feed pull can run at the same time; for a product in both, the batch committed later stands (R-09).
  - The last successful update moves only at the atomic commit (FR-008b, scenario 11).
- **Rationale**: FR-008, FR-008a to FR-008c, SC-002. Serverless has no resident worker (001 R-11), so background work uses `after()` plus job entry points.
- **Alternatives**: A queue service (out of scope for the demo); always synchronous (a 10,000-row file could exceed what a user should wait for); incremental batches with checkpoints (introduces the half-updated state the spec forbids).

## R-06: Isolation for new data, and how system jobs reach it

- **Decision**: New pharmacy-owned tables (listings, imports, sync records, feed settings) are reached only through one scoped port, `PharmacyDataAccess`, whose methods take a `PharmacyScope` and never a pharmacy ID. Routes contain no pharmacy ID in path or body. Cross-pharmacy import and file IDs resolve to 404. The CSV `pharmacy_id` column is compared against the scope, never used for routing.
  - **System jobs** (feed pulls) have no session. `UnscopedHandle.scopeFor(pharmacyId)` returns a `PharmacyScope` for a `system:<job>` actor, writes an audit entry, and is refused for `admin:` actors (FR-027: admins get no data-editing functions). The feed puller then calls the **same Feed Import code path** a staff upload uses, so isolation and validation cannot differ.
  - The architecture test that allows `createPharmacyScope` only in `guards.ts` is amended to also allow `src/data/db/memory/unscoped-access.ts`.
  - Read-only system queries the stale check and catalog refresh need (for example "all verified pharmacies with their last update") are `UnscopedHandle` methods, audited per call.
- **Rationale**: Principle II (enforcement at the data-access level, unscoped access explicit and auditable) and the requirement that a feed pull follows the same checks as an upload.
- **Alternatives**: Jobs writing through raw repositories (bypasses the scope); a scope created from the CSV's `pharmacy_id` (trusts client data).

## R-07: POS Feed Connector adapter, feed settings and credentials

- **Decision**: `PosFeedAdapter` is **one-to-many by construction**: every call takes a `FeedConnection` (`pharmacyId`, `address`, optional credential) so one adapter instance serves every pharmacy (constitution Principle III). Operations: `testConnection(connection)` and `pullFeed(connection)`; the pull returns `AdapterResult<{ content: string }>` where `content` is a file in the standard CSV format (R-02), which goes straight into Feed Import. There is no feed-specific parser.
  - **Mock**: a table of demo feed addresses (`https://pos.demo/feeds/<name>`), each returning a CSV generated in the standard format with the pharmacy's `pharmacy_id`; special addresses demonstrate: a feed with some bad rows, a feed in the wrong format, one that rejects the credential (`no_match`, a negative answer shown as "the feed refused the connection"), and one that never answers. Unknown addresses return `no_match`. Fault modes `unavailable` and `slow` apply to every address. Unavailable (could not answer) is reported to staff as a connection problem, not as an input error (Principle IV).
  - **Settings**: address (must be `https://`, at most 2,048 characters, no embedded credentials, no `localhost` or private-network host names), interval (15 to 1,440 minutes), enabled flag, latest test result, latest pull result. Saving or changing settings runs the connection test first and enables the feed only when it passes; a failed test leaves the feed disabled (or the previous enabled settings untouched when editing, see data-model).
  - **Credential**: optional "access key". Stored encrypted (AES-256-GCM, key derived from `FEED_SECRET` with HKDF, random IV per value). The API and screens show only a mask and the last four characters; the key is never returned, logged, put in a summary or an error message (FR-012a). The logger redaction list gains the credential field names.
  - **Pull**: the `pull-feeds` job selects enabled feeds whose `nextPullAt` has arrived, pulls each, and passes the content to Feed Import with source `feed` under the pharmacy's system scope. Success moves the freshness time even if nothing changed. Failure or non-conforming content records the failure on the feed settings and the import list and changes no listing (FR-015).
  - **Real-world note**: a real connector would add outbound request safeguards (allow-listed hosts, no redirects to private addresses); the demo makes no outbound calls.
- **Rationale**: FR-012 to FR-017, Principles III and IV, constitution "POS feed connector interface MUST support one-to-many".
- **Alternatives**: Storing the key in clear (violates FR-012a); a push-based feed endpoint (the spec describes pulls); per-pharmacy adapter instances (not one-to-many).

## R-08: Freshness, sync records and the stale-alert state

- **Decision**:
  - **One time per pharmacy**: a `SyncRecord` is written for each manual save that changed data (counts), each accepted file or pull (counts, including when no value changed), and each rejected or failed import or pull (does not count). The pharmacy's **last successful update** is the latest counting record. Listings keep `updatedAt` for audit only and nothing reads it for freshness (FR-019a).
  - **Never updated**: the 24-hour window starts at the pharmacy's first verification, taken from the decision time of its first approved registration or resubmission request (001 history), so no 001 entity changes.
  - **Stale** = verified and now minus reference time greater than 24 hours. The dashboard computes this on read from the `Clock`.
  - **Alert per stale period**: a stale period is identified by its reference time (the last counting update, or the first-verification time if there is none). `StaleAlert` is unique per (`pharmacyId`, `periodKey`) among alerts that are not `cancelled`, so a second run, or two overlapping runs, cannot create a second alert for the same period; an alert cancelled because the pharmacy stopped being verified does not block a new one if the pharmacy is verified again and the same period is still stale. A new period begins only after a new counting update. The alert is queued through 001's notification outbox with a new type `stale_alert`; `retry-emails` (every 5 minutes) retries it.
  - **Cancelling**: when a counting update is committed, a pending alert for that pharmacy is cancelled (alert status `cancelled`, outbox status `cancelled`). The outbox retry also asks a **send guard** registered for `stale_alert` before each attempt: the alert must still be pending, the pharmacy must still be verified and the data must still be stale. This also covers a pharmacy that is revoked or edited back to pending while an alert is queued (FR-025).
  - **Recipient**: only the pharmacy's owner account.
- **Rationale**: FR-019 to FR-025 and SC-007, SC-008; fixes the baseline job that re-alerted on every run (spec Baseline Deviations).
- **Alternatives**: A `lastAlertAt` column on the pharmacy (cannot tell a new period from the old one after an update, and changes a 001 entity); per-listing staleness (spec forbids it).

## R-09: Manual entry, feed overwrite and concurrency

- **Decision**: A manual save is an **upsert** of one listing (`PUT /api/pharmacy/listings/{catalogId}`) validated by the same price and stock rules as Feed Import (one shared validator module, so there is one definition). It is rejected for an unknown catalog ID, and for a discontinued one except that the stock of an existing listing of a discontinued product may be set to 0 (this is how staff remove it; the price is still validated). Saving the same values again returns success with `changed: false` and writes no sync record (it does not count). While the pharmacy has an enabled feed the editor shows the replacement warning (the listings response includes `feedEnabled`). A feed pull simply writes every product it reports, so it overwrites manual changes and leaves unreported products alone (FR-003a).
  - Concurrency: each batch (an import, or one manual save) applies atomically in the repository's critical section; for a product in two concurrent batches the batch committed later stands, and neither can leave a corrupted value (edge cases). Listings need no version number because the specified rule is "later one stands".
- **Rationale**: FR-001 to FR-003a, FR-010, edge cases.
- **Alternatives**: Optimistic version checks on listings (the spec chose last-writer-wins, so they would turn a defined outcome into an error).

## R-10: Catalog search and the shared consumer view

- **Decision**: `GET /api/catalog?q=` searches brand name, generic name and exact catalog ID, case-insensitively by substring, active products first, 25 per page with a cursor. Read-only: there is no write endpoint. Access requires a logged-in staff session (an administrator gets 403, consistent with FR-027; anonymous 401). Discontinued products are shown with a "discontinued" label so staff can tell why a save is refused.
  - `logic/listings/consumer-view.ts` converts a listing + catalog product + pharmacy last-update time + verification status into the consumer shape (stock status as text "In stock" or "Out of stock", price with two decimals, full presentation, Rx-only label, pharmacy last-updated time, stale label when over 24 hours). The staff preview uses it today and feature 003 must use it for search results so the preview matches what consumers see (User Story 4 independent test).
  - Discontinued products and unverified pharmacies are excluded from the consumer view; the preview lists excluded listings separately with the reason in text.
- **Rationale**: FR-021, FR-033 to FR-035, Principle VIII (presentation always from the catalog, never copied into the listing).
- **Alternatives**: Duplicating presentation fields on listings (could drift and violates FR-035).

## R-11: Accessibility testing for the new screens (Principle VII)

- **Decision**: Same approach as 001 R-08, extended:
  - **Automated**: axe-core in Playwright on every new page and state: editor (valid, error, feed warning), upload (idle, error, small summary, processing, failed), feed setup (connected, failed), dashboard (fresh, stale, processing, failed feed), preview (verified, not verified), catalog search (results, empty).
  - **Keyboard-only e2e**: manual save, CSV upload with rejected rows, feed setup, dashboard to preview. File inputs have visible labels and instructions; the rejected-row list is a real table with a caption and column headers; the row-reason text names the row and the field.
  - **Text states**: "Fresh" and "Out of date", "Processing", "Failed", "Accepted", "Rejected" are text, never colour or icon alone (FR-036). Processing completion and save results are announced in `aria-live` regions; errors move focus to an error summary (001's `ErrorSummary`).
  - **Manual**: `docs/accessibility-checklist.md` gains rows for these screens (screen reader on upload summary and rejected rows, 200 percent zoom and 320 px reflow of tables, target size). SC for this feature is signed off only after a person runs them.
- **Rationale**: The constitution requires each plan to say how accessibility is tested, with automated and manual checks.

## R-12: Layer enforcement for the new folders

- **Decision**: The existing dependency-cruiser rules already cover the new folders by path (`logic`, `data`, `interface`, `presentation`). Additions: (1) `logic/feed-import` is the only importer of the CSV reader and of row validation (others call its service), so Feed Import stays the single entry; (2) the "no unscoped repository import" rule covers the new repositories; (3) scope creation is allowed in `guards.ts` and the unscoped-access implementation only (R-06); (4) the float-in-price rule (R-03).
- **Rationale**: Principle I and VI; a violation becomes a failing test.

## R-13: Test matrix (Principle VI)

- **Input validation**: price table (valid: `0.10`, `19.99`, `99999.99`, `5`; invalid: `0`, `0.00`, `-1`, `3.999`, `1e3`, `1,000.00`, `$5`, ` 5`, `5.`, `.5`, `05`, `100000`, empty, text), stock table (valid `0`, `1`, `1000000`; invalid `-1`, `1.5`, `1e2`, `abc`, ` 1`, `01`, `1000001`), unknown and discontinued catalog IDs (stock 0 on an existing listing of a discontinued product is saved), an over-4 MB file stopped by the upload screen's size check, missing fields, duplicates in a file, every whole-file rejection case in R-02, oversize body, wrong type, interval boundaries 14 / 15 / 1440 / 1441, feed address rules.
- **Data isolation**: for each endpoint and job, staff A cannot read or change B's listing, import, feed settings, dashboard or preview (404 and no change), including guessed IDs; a file with B's `pharmacy_id` uploaded by A is rejected entirely and changes nothing for either; a feed pull for A never writes B's listings; a stale alert goes only to its own pharmacy's owner.
- **Access rules**: anonymous 401; admin 403 on every staff data function; staff of a pending, verified and rejected pharmacy can manage (FR-029) and the preview of an unverified pharmacy says it is not visible; staff with no pharmacy get a clear refusal; unauthenticated cron call refused.
- **Degraded behaviour** (mock fault modes): drug reference `unavailable`, `slow` and invalid data leave the catalog unchanged, record a failed refresh and reschedule; saves and imports still validate against the held catalog; POS feed `unavailable`, `slow`, `no_match` and non-conforming content keep listings and show a failed attempt; email `unavailable` leaves the alert pending, retried and delivered once, and cancelled when data is updated first.
- **Concurrency and exactness**: two simultaneous uploads (one refused), CSV and feed at once (later committed value stands), manual save during an import, all-or-nothing import commit (injected failure before commit changes nothing), a cancelled alert not blocking a new one for the same period after re-verification, first-verification time for a resubmitted pharmacy, only the latest finished CSV and feed import kept and the temporary file deleted after processing, an import stuck over 10 minutes failed when read or when a new upload starts, one alert per period under repeated and overlapping stale checks.

## R-14: Demo and seed additions

- **Decision**: The seed runs a real catalog refresh from reference v1 (so the refresh path is exercised from start), gives the seeded verified pharmacies listings and sync records (one fresh from a manual save; one more than 24 hours old with an enabled feed, ready to demonstrate the stale alert and a feed pull) and gives the pending pharmacy a few listings. The demo page gains: reference version switch (v1, v2, v3), two new fault toggles (Drug Reference, POS feed), and the job list gains the four new jobs.
- **Rationale**: Lets every degraded and normal behaviour be shown in minutes without waiting a day.