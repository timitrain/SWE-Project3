# Feature Specification: Pharmacy Data Management

**Feature Branch**: `002-pharmacy-data-management` (no git branch created; spec directory only)

**Created**: 2026-11-28

**Status**: Draft

**Input**: User description: "Pharmafind pharmacy data management. Builds on accounts and verification. Staff keep stock and price current by manual entry, CSV upload or an automatic POS feed they connect and test. A file not in the standard format is rejected entirely; in a conforming file, invalid rows are rejected and valid rows saved, with a summary. A dashboard shows the last successful update and a preview of the public listing. Manual saves count as updates. Staff are emailed once when data becomes more than 24 hours old, and failed emails are retried."

## Clarifications

### Session 2026-11-29

- Q: If a feed pull or CSV upload succeeds but every row matches what is already saved, should it count as a successful update that resets the 24-hour freshness clock? → A: Yes for feed pulls and CSV uploads: if the file is accepted and at least one valid row is checked, the freshness time resets even if nothing changed. A no-change manual save still does not count.
- Q: When a manager uploads a large CSV, should they wait on the screen or should it be processed in the background? → A: Small files show the summary immediately. Larger files show "processing", can be left safely, and the summary appears on the dashboard when done. (Superseded on 2026-11-30: every file is checked and saved during the upload itself; see the 2026-11-30 session.)
- Q: If a pharmacy has an automatic feed enabled and a manager also changes a product by hand, should the next feed pull overwrite that manual change? → A: Yes, the feed always overwrites. While an enabled feed exists, the editor warns that manual changes to products in the feed will be replaced at the next pull.
- Q: If a manager uploads the wrong CSV and it is accepted, should Pharmafind offer a way to undo that import? → A: No undo. The manager fixes a mistake by uploading a corrected file; the dashboard shows import summaries and the kept file copies let staff see what was uploaded. (Superseded on 2026-11-30: no import history or file copies are kept; see the next session.)

### Session 2026-11-30

- Q: Should Pharmafind keep a history of past imports and copies of imported files for staff to view or download? → A: No. Only the summary of the most recent finished CSV upload and the most recent finished feed pull are kept, each replaced by the next finished import from the same source; a failed attempt is shown beside the last finished summary and does not replace it. Files are never stored; there is no past-imports list and no file download.
- Q: Should large CSV files still be processed in the background with a "processing" state? → A: No. Every file within the size and row limits is checked and saved during the upload itself, and the summary is shown on the upload screen when it finishes. There is no background processing, no "processing" state and no one-upload-at-a-time lock; two uploads at the same time are each applied whole, and for a product in both the later one stands.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Update stock and price by hand (Priority: P1)

A pharmacy manager (such as Patricia, at a small pharmacy) opens the listing editor, picks a product from the Pharmafind catalog (or one already listed), enters the stock count and price, and saves. The save is confirmed, or the manager is told exactly what is wrong.

**Why this priority**: This is the simplest way to get data into Pharmafind and the only option for pharmacies without an inventory system. It is the minimum viable data path.

**Independent Test**: Log in as staff of a registered pharmacy, add a listing for a catalog product with a valid stock and price, edit it, try an invalid value, and confirm the saved values, the error messages, and a refreshed pharmacy-level "last updated" time.

**Acceptance Scenarios**:

1. **Given** a logged-in staff member of a registered pharmacy, **When** they choose a catalog product and save a whole-number stock (zero or more) and a positive price, **Then** the listing is saved, the save is confirmed, and the pharmacy's last successful update time is now.
2. **Given** an existing listing, **When** staff change its stock or price and save, **Then** the new values replace the old ones and the pharmacy's last successful update time is now.
3. **Given** a stock that is negative, fractional or not a number, or a price that is zero, negative, not a number, or has more decimal places than prices allow, **When** staff save, **Then** nothing is saved and the message says which value is invalid and why.
4. **Given** a product that is not in the catalog, **When** staff try to list it, **Then** it is refused.
5. **Given** a request that refers to another pharmacy's listing, **When** staff submit it, **Then** it is denied and that listing is unchanged.
6. **Given** a successful manual save, **When** the dashboard is viewed, **Then** that save is the last successful update (see User Story 4).
7. **Given** the pharmacy has an enabled automatic feed, **When** staff open the listing editor, **Then** a visible warning says that manual changes to products that the feed reports will be replaced at the next pull.
8. **Given** a manual change to a product that the enabled feed reports, **When** the next feed pull is accepted, **Then** the feed's value replaces the manual one.
9. **Given** a manual change to a product that the enabled feed does not report, **When** feed pulls run, **Then** the manual value stays.

---

### User Story 2 - Upload a CSV from the pharmacy's own system (Priority: P1)

A manager who already uses an inventory system exports a CSV file in Pharmafind's standard format and uploads it. If the file as a whole is not in the standard format, it is rejected and nothing changes. If it conforms, each row is checked: valid rows are saved, invalid rows are rejected, and the manager sees a summary of how many rows were accepted and rejected, and why each rejected row failed.

**Why this priority**: It lets pharmacies with existing systems update many products at once without re-keying, which is the main pain point for the supply side.

**Independent Test**: Upload a conforming file with some bad rows and confirm the valid rows are saved, the bad ones are rejected with reasons, and the summary counts are right. Upload a non-conforming file and confirm nothing changed.

**Acceptance Scenarios**:

1. **Given** a file in the standard format with only valid rows, **When** staff upload it, **Then** all rows are saved and the summary shows all accepted and none rejected.
2. **Given** a conforming file with some invalid rows (non-positive or malformed price, stock not a whole number or negative, unknown catalog ID, missing required field, duplicate product in the file), **When** staff upload it, **Then** the valid rows are saved, each invalid row is rejected and never corrected, and the summary lists the accepted and rejected counts and a reason per rejected row.
3. **Given** a file that is not in the standard format (unreadable, wrong or missing columns, unsupported type, over the size or row limit, or empty), **When** staff upload it, **Then** the whole file is rejected, nothing is saved, and the manager is told why.
4. **Given** a conforming file with only invalid rows, **When** staff upload it, **Then** nothing is saved and the summary shows all rows rejected.
5. **Given** a file that identifies a different pharmacy than the logged-in one, **When** staff upload it, **Then** the whole file is rejected and nothing changes for either pharmacy.
6. **Given** products the pharmacy lists that are not in the uploaded file, **When** the import finishes, **Then** those listings are unchanged.
7. **Given** an import that accepted at least one valid row, **When** the import finishes, **Then** its summary is shown (on the upload screen or the dashboard) until the next upload replaces it, no copy of the file is kept, and the last successful update time moves to now.
8. **Given** a conforming file whose valid rows all match what is already saved, **When** staff upload it, **Then** nothing in the listings changes, the summary shows the rows as accepted, and the last successful update time still moves to now.
9. **Given** a small file (for example a few dozen rows), **When** staff upload it, **Then** the summary is shown on the upload screen as soon as it is processed.
10. **Given** a file near the 10,000-row limit, **When** staff upload it, **Then** the screen says in text that the file is being checked, and the summary appears on the upload screen when it finishes; there is no background "processing" state.
11. **Given** a system problem while a file is being checked or saved (not bad rows), **When** it happens, **Then** no listing is changed, the manager is told that nothing was changed and that the file can be uploaded again, and the last successful update time is unchanged.
12. **Given** two CSV uploads for the same pharmacy at nearly the same time, **When** both finish, **Then** each is applied whole (never half), and for a product in both files the one saved later stands.

---

### User Story 3 - Connect and test an automatic POS feed (Priority: P2)

A manager whose point-of-sale system supports it connects an automatic feed by giving the feed address and how often to pull. The system tests the connection first. If it works, the feed is enabled and pulls on schedule without anyone clicking anything, and the data goes through exactly the same checks as a CSV upload. If the test fails, the feed is not enabled and the manager gets a clear error.

**Why this priority**: It removes the manual effort entirely for compatible systems, but Stories 1 and 2 already deliver a working listing without it.

**Independent Test**: Connect a (simulated) feed that works and confirm it is enabled and a scheduled pull updates listings. Connect one that fails and confirm it is not enabled and an error is shown.

**Acceptance Scenarios**:

1. **Given** a staff member of a registered pharmacy, **When** they enter a feed address and a pull interval within the allowed range, **Then** the system tests the connection before anything is saved as enabled.
2. **Given** a connection test that works, **When** the test finishes, **Then** the feed is enabled and scheduled, and the manager sees that it is connected.
3. **Given** a connection test that fails, **When** the test finishes, **Then** the feed is not enabled and the manager sees a clear error and can correct the settings.
4. **Given** an enabled feed that is due, **When** the scheduled pull runs and returns conforming data, **Then** the rows are checked and saved by the same rules as a CSV upload and the last successful update time moves to now, with no manager action, even if the pulled values match what is already saved.
5. **Given** an enabled feed whose pull fails or returns non-conforming data, **When** the scheduled pull runs, **Then** nothing is overwritten, the failure is recorded, and the dashboard shows that the latest feed attempt failed.
6. **Given** an enabled feed, **When** staff disable it or change its settings, **Then** scheduled pulls stop or use the new settings (and a changed feed is tested again before being enabled).
7. **Given** staff of another pharmacy, **When** they try to view or change this pharmacy's feed settings, **Then** access is denied.

---

### User Story 4 - See when data was last updated and how it looks to searchers (Priority: P1)

A manager opens a dashboard showing when her data was last successfully updated, from which source, and whether it is fresh or older than 24 hours (with a warning if so). She can also preview her listing exactly as consumers see it: stock status, price, presentation, last-updated time and verified status.

**Why this priority**: It lets the manager trust and check her listing, and gives her the information needed to spot problems early.

**Independent Test**: Make a manual save, confirm the dashboard shows it as the last update; leave the data older than 24 hours (in a test) and confirm the warning; open the preview and confirm it matches what a consumer search shows.

**Acceptance Scenarios**:

1. **Given** a pharmacy with a recent successful update, **When** staff open the dashboard, **Then** they see the time and source (manual, CSV or automatic feed) of the last successful update and a status showing the data is fresh.
2. **Given** a pharmacy whose last successful update is more than 24 hours old, **When** staff open the dashboard, **Then** the last update time is shown with a warning that the data is out of date.
3. **Given** an import that was rejected entirely, or accepted no valid rows, or a feed pull that failed, **When** staff open the dashboard, **Then** the last successful update time is unchanged.
4. **Given** a pharmacy with listings, **When** staff open the preview, **Then** they see each listing as a consumer would, including stock status, price, presentation, the pharmacy's last successful update time (the same for every listing), and whether the pharmacy is verified.
5. **Given** a pharmacy that is not verified, **When** staff open the preview, **Then** it says clearly that the listing is not visible to consumers yet and why.
6. **Given** the dashboard of an enabled automatic feed, **When** staff look at it, **Then** they see whether the latest feed attempt succeeded or failed.
7. **Given** staff of another pharmacy, **When** they try to open this pharmacy's dashboard or preview, **Then** access is denied.

---

### User Story 5 - Be emailed once when data goes stale (Priority: P2)

When a verified pharmacy's data becomes more than 24 hours old, its staff receive one email telling them so. They are not emailed again for the same stale period. If the email cannot be sent, it is retried until it goes through.

**Why this priority**: It lets managers catch a broken feed or a forgotten update without checking the dashboard, but the dashboard warning already covers the basics.

**Independent Test**: Let a verified pharmacy's data pass 24 hours without an update (in a test) and confirm exactly one email is sent. Repeat checks and confirm no second email. Make the email service fail once and confirm it is retried and delivered. Update the data and let it go stale again to confirm a new alert.

**Acceptance Scenarios**:

1. **Given** a verified pharmacy whose last successful update becomes more than 24 hours old, **When** the next check runs, **Then** one email is sent to the pharmacy's staff account saying the data is out of date and when it was last updated.
2. **Given** an alert already sent for the current stale period, **When** later checks run while the data is still stale, **Then** no further alert is sent.
3. **Given** a pharmacy whose data was stale and then updated successfully, **When** the data later becomes more than 24 hours old again, **Then** a new alert is sent.
4. **Given** the email service fails when sending an alert, **When** the failure happens, **Then** the alert is kept as pending and retried at regular intervals until delivered.
5. **Given** a pending alert retry, **When** the pharmacy's data is updated before the retry succeeds, **Then** the pending alert is cancelled.
6. **Given** a pharmacy that is not verified, **When** its data is more than 24 hours old, **Then** no stale alert is sent.
7. **Given** several pharmacies are stale at once, **When** the check runs, **Then** each pharmacy's staff receive only an alert about their own pharmacy.

---

### User Story 6 - Catalog is loaded from the drug reference and kept current (Priority: P1)

Pharmafind keeps its own product catalog, loaded from the external drug reference and refreshed automatically every night. Each catalog product is one exact presentation with its brand and generic names, dosage form, strength, pack size, prescription-only status and general information. Staff can search and browse the catalog (read-only) to find the products and catalog IDs they need for manual entry and CSV files, but cannot add or change catalog products.

**Why this priority**: Manual entry, CSV import and the automatic feed all check products against the catalog, and consumer search shows its presentation and prescription-only data. No other story in this feature works without it.

**Independent Test**: With a simulated drug reference, run the refresh and confirm products appear in the catalog with all fields. Change a product in the reference, refresh, and confirm the change. Make the reference unavailable, refresh, and confirm the existing catalog is unchanged and a retry is scheduled. As staff, search the catalog by name and find a product's catalog ID.

**Acceptance Scenarios**:

1. **Given** the drug reference is available, **When** the nightly refresh runs, **Then** new products are added, changed products are updated, and each product shows its catalog ID, brand name, generic name, dosage form, strength, pack size, prescription-only status and general information.
2. **Given** the drug reference is unavailable or returns invalid data, **When** the refresh runs, **Then** the catalog already held is kept unchanged, the failure is recorded, and the refresh is retried later.
3. **Given** a product that no longer appears in the drug reference, **When** the refresh runs, **Then** the product is marked discontinued rather than deleted.
4. **Given** a logged-in staff member, **When** they search the catalog by brand or generic name, **Then** they see matching products with their catalog ID and full presentation, and cannot edit them.
5. **Given** a product's prescription-only status or presentation changes in the reference, **When** the refresh completes, **Then** the catalog shows the new values, and listings of that product show them too without any staff action.
6. **Given** a visitor who is not logged in, **When** they try to browse the catalog through the pharmacy portal, **Then** they are asked to log in.

---

### Edge Cases

- A CSV upload and a feed pull for the same pharmacy run at the same time: both complete, and for any product that appears in both, the later saved value stands.
- A manager changes a product by hand and the enabled feed also reports it: the feed value replaces the manual one at the next accepted pull, as warned in the editor.
- A very large file: a file over the size or row limit is rejected entirely with a message stating the limit.
- A price with more decimal places than allowed (for example 3.999): the row is rejected, not rounded.
- A price or stock that looks valid but has stray characters, thousands separators, or a currency symbol: the row is rejected with a reason.
- The same catalog product appears twice in one file: both rows are rejected as ambiguous, and neither is saved.
- A manual save and an import occur at nearly the same moment on the same product: the later one stands and neither leaves a corrupted value.
- The feed address stops responding after being enabled: the failure is recorded, existing listings are kept, and the stale rules apply as time passes.
- The external drug reference is unavailable: rows are still checked against the catalog Pharmafind already holds; the catalog refresh is retried later (constitution Principle IV).
- A row or manual save refers to a discontinued product: it is rejected with a reason, except that a manual save setting stock to 0 on an existing listing of it is allowed so staff can remove it.
- A product is discontinued while a pharmacy still lists it: the listing stays visible to the pharmacy's staff with a "discontinued" notice and is hidden from consumers.
- The email service is down for a long time: the alert stays pending and is retried, and is dropped once the pharmacy's data is updated.
- A pharmacy that has never had any data update: see Assumptions for when its 24 hours start.
- A pharmacy goes from verified back to pending or rejected: its listings and dashboard stay available to its staff, consumers stop seeing it, and stale alerts stop while it is not verified.
- Staff submit an empty manual save (no changes): it is accepted without error and does not count as an update.
- A healthy feed keeps returning the same values because stock and prices have not changed: each accepted pull still counts as a successful update, so the pharmacy is not shown as out of date.
- A pharmacy updates only one of its products: the whole pharmacy counts as updated, and every one of its listings shows the new last-updated time.

## Requirements *(mandatory)*

### Functional Requirements

**Manual entry**

- **FR-001**: Staff of a registered pharmacy MUST be able to add a listing for a product in the Pharmafind catalog, and edit the stock and price of any of their pharmacy's existing listings.
- **FR-002**: The system MUST validate every manual save: stock a whole number of zero or more, price a number greater than zero with no more decimal places than the allowed price format, and the product present in the catalog and not discontinued (except that stock may be set to 0 on an existing listing of a discontinued product, see FR-034). An invalid save MUST be refused with a message identifying the invalid value.
- **FR-003**: A successful manual save MUST be confirmed to the user and MUST count as a successful update.
- **FR-003a**: While a pharmacy has an enabled automatic feed, the listing editor MUST show a warning that manual changes to products the feed reports will be replaced at the next accepted pull. An accepted pull MUST replace the stock and price of every product it reports, including ones changed by hand, and MUST leave products it does not report unchanged.

**CSV import**

- **FR-004**: Staff MUST be able to upload a CSV file in Pharmafind's standard format to update their own pharmacy's listings.
- **FR-005**: A file that is not in the standard format (unreadable, unsupported type, missing or wrong columns, empty, or over the size or row limit) MUST be rejected entirely, with nothing saved and a message explaining why.
- **FR-006**: In a conforming file, each row MUST be checked for: a catalog ID that exists and is not discontinued, a stock that is a whole number of zero or more, a price greater than zero with no more decimal places than allowed, all required fields present, and the catalog ID not repeated in the same file.
- **FR-007**: Valid rows MUST be saved and invalid rows MUST be rejected without being altered or corrected. A file with no valid rows MUST save nothing.
- **FR-008**: After each import the system MUST show the manager a summary: rows accepted, rows rejected, and the reason for each rejected row. For a CSV upload the summary MUST appear on the upload screen as soon as the upload finishes.
- **FR-008a**: Every conforming file within the size and row limits MUST be checked and saved during the upload itself; there MUST NOT be background processing or a "processing" state. While an upload is being checked, the screen MUST say so in text.
- **FR-008b**: Each import MUST be applied whole or not at all, and the last successful update time MUST move only when an import is saved. Two uploads at the same time MUST each be applied whole; for a product in both, the one saved later stands.
- **FR-008c**: If a system problem (not bad rows) stops an import, the system MUST NOT change any listing: the import MUST be shown as "failed", the manager MUST be told that nothing was changed, and the manager MUST be able to upload the file again.
- **FR-009**: The system MUST NOT keep an import history or copies of imported files. For each pharmacy it MUST keep only the summary of the most recent finished CSV upload and of the most recent finished feed pull and, for each source, the most recent failed attempt (FR-008c) until the next import of that source finishes. A finished import replaces the previous finished one of its source. An uploaded file MUST be read from the upload request and discarded when the request ends; it is never stored. The system does not offer undoing an import; a mistake is corrected by uploading a corrected file.
- **FR-010**: Products the pharmacy lists that are absent from the file MUST NOT be changed or removed.
- **FR-011**: A file that identifies a pharmacy other than the logged-in staff member's pharmacy MUST be rejected entirely.

**Automatic POS feed**

- **FR-012**: Staff MUST be able to connect an automatic feed for their own pharmacy by entering the feed address and a pull interval within the allowed range.
- **FR-012a**: Feed credentials entered by staff MUST be stored protected, MUST NOT be shown again in full after saving, and MUST NOT appear in logs, summaries or error messages.
- **FR-013**: The system MUST test the connection before enabling the feed, and MUST enable and schedule it only if the test succeeds. A failed test MUST leave the feed disabled and show a clear error.
- **FR-014**: An enabled feed MUST be pulled automatically on its interval with no manager action, and pulled data MUST pass through the same file-conformance and row checks, saving, and summary as a CSV upload.
- **FR-015**: A failed pull, or a pull returning non-conforming data, MUST NOT change existing listings, MUST be recorded, and MUST be shown on the dashboard as a failed attempt.
- **FR-016**: Staff MUST be able to disable their feed and change its settings; changed settings MUST be tested again before the feed is enabled with them.
- **FR-017**: The system MUST support many pharmacies each having their own feed settings, kept separate from one another.

**Dashboard and preview**

- **FR-018**: Staff MUST be able to view a dashboard showing the time and source (manual, CSV, or automatic feed) of their pharmacy's last successful update, and whether it is fresh or more than 24 hours old, with a visible warning when it is older.
- **FR-019**: The "last successful update" MUST be the most recent of: a manual save that changed data, a CSV upload that accepted at least one valid row, or a feed pull that accepted at least one valid row. An accepted file or pull counts even when its values match what is already saved. Rejected files, imports with no valid rows, failed pulls, and manual saves that change nothing MUST NOT count.
- **FR-019a**: Freshness MUST be tracked for the pharmacy as a whole, not per product. The pharmacy's last successful update time (FR-019) MUST be the only "last updated" time shown for any of its listings, to staff and to consumers, and when it is more than 24 hours old every listing of that pharmacy MUST be treated as out of date. There MUST NOT be a separate per-listing stale status.
- **FR-020**: For an enabled feed the dashboard MUST show whether the latest feed attempt succeeded or failed.
- **FR-020a**: The dashboard MUST show the summary of the most recent CSV upload and of the most recent feed pull (FR-009): rows accepted, rows rejected, and the reason for each rejected row, so problems in an automatic feed are visible to staff. A failed import MUST be shown as "failed".
- **FR-021**: Staff MUST be able to preview their pharmacy's listings as consumers see them (stock status, price, presentation, the pharmacy's last successful update time (the same for every listing), verified status), and for a pharmacy that is not verified the preview MUST state that consumers cannot see it yet.

**Stale-data alerts**

- **FR-022**: When a verified pharmacy's last successful update becomes more than 24 hours old, the system MUST send one email to the pharmacy's staff account stating that the data is out of date and when it was last updated.
- **FR-023**: The system MUST NOT send a second alert for the same stale period. A new alert MUST be possible only after the pharmacy has had a successful update and then become stale again.
- **FR-024**: If an alert email cannot be sent, the system MUST keep it as pending and retry at regular intervals until it is delivered, and MUST cancel the retry if the pharmacy's data is updated first.
- **FR-025**: Alerts MUST NOT be sent for pharmacies that are not verified, and each alert MUST go only to the staff of the pharmacy it concerns.

**Access, isolation and exactness**

- **FR-026**: Every manual save, import, feed setting, dashboard view and preview MUST be limited to the pharmacy linked to the logged-in staff account, determined from the login session and never from a value supplied by the client. Other pharmacies' data MUST be indistinguishable from nonexistent data.
- **FR-027**: Anonymous users and consumers MUST be denied all of these functions; administrators are not granted staff data-editing functions by this feature.
- **FR-028**: Prices MUST be stored, shown and compared exactly as entered, with no rounding, truncation or loss of precision at any step.
- **FR-029**: A pharmacy MUST be able to manage its listings, feed and dashboard while its status is pending, verified, or rejected. Only verified pharmacies' listings are visible to consumers (as defined by the accounts and verification feature).

**Product catalog**

- **FR-030**: The system MUST keep its own product catalog loaded from the external drug reference. Each catalog product MUST be one exact presentation with: catalog ID, brand name, generic name, dosage form, strength, pack size, prescription-only status, and general information.
- **FR-031**: The catalog MUST be refreshed automatically every night, adding new products and updating changed ones, without anyone clicking anything.
- **FR-032**: If the drug reference is unavailable or returns invalid data, the existing catalog MUST be kept unchanged, the failure MUST be recorded, and the refresh MUST be retried later. A failed or partial refresh MUST NOT remove or corrupt existing catalog products.
- **FR-033**: Logged-in staff MUST be able to search the catalog by brand or generic name and see each product's catalog ID and full presentation. Staff MUST NOT be able to add, change or remove catalog products.
- **FR-034**: A product that no longer appears in the drug reference MUST be marked discontinued, not deleted. New listings and updates for a discontinued product MUST be rejected, except that staff MAY set stock to 0 on their own existing listing of it by manual entry so they can remove it; existing listings of it MUST be hidden from consumers and shown to staff with a "discontinued" notice.
- **FR-035**: A listing MUST always show its catalog product's current presentation and prescription-only status; a listing MUST NOT override them.

**Accessibility of the pharmacy portal (constitution Principle VII)**

- **FR-036**: Every screen in this feature (listing editor, CSV upload and summary, feed setup, dashboard, preview, catalog search) MUST meet WCAG 2.2 Level AA, including full keyboard use with visible focus and use with a screen reader. Fresh, stale, failed, accepted and rejected states MUST each be conveyed by text as well as by colour or icon, and error messages MUST name the field or row at fault in text.

### Key Entities *(include if feature involves data)*

- **Listing**: A pharmacy's offer of one catalog product. Pharmacy, catalog product, stock (whole number, zero or more), price, time of last change (kept as a record only; not used for freshness).
- **Catalog Product**: One exact presentation in the Pharmafind catalog, loaded from the drug reference. Catalog ID, brand name, generic name, dosage form, strength, pack size, prescription-only status, general information, status (active or discontinued), last refreshed time. Read-only to staff.
- **Catalog Refresh**: One run of the nightly catalog update. Time, outcome (succeeded or failed), products added, updated and discontinued.
- **Import**: One CSV upload or one feed pull. Pharmacy, source, time, status (finished or failed), outcome (rejected entirely, accepted with some rows rejected, accepted fully), rows accepted, rows rejected with reasons. Only the latest finished import per source (one CSV upload, one feed pull) is kept for each pharmacy; no file copy is kept.
- **Sync Record**: The record of an update used by the dashboard and alerts. Pharmacy, source (manual, CSV, feed), time, whether it counts as a successful update (an accepted file or pull counts even if no values changed). The most recent record that counts gives the pharmacy's last successful update time, which is the freshness time for all its listings.
- **Feed Settings**: A pharmacy's automatic feed configuration. Feed address, pull interval, enabled or disabled, result of the latest connection test, result of the latest pull.
- **Stale Alert**: An email about out-of-date data. Pharmacy, stale period it belongs to, status (pending, sent), number of attempts.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A manager can add or change one product's stock and price in under 1 minute.
- **SC-002**: A manager can upload a conforming file of 1,000 rows and see the result summary within 1 minute. A file at the row limit (for example 10,000 rows) shows its summary on the upload screen within 1 minute.
- **SC-003**: In 100% of tested non-conforming files, nothing is saved; in 100% of tested conforming files, exactly the valid rows are saved and the accepted and rejected counts in the summary match.
- **SC-004**: A manager can connect and test an automatic feed in under 5 minutes, and sees a clear result (enabled or error) every time.
- **SC-005**: 100% of tested prices are saved and displayed exactly as entered, including values such as 0.10 and 19.99, with no rounding.
- **SC-006**: A manager can see the last successful update and the public preview in under 30 seconds after logging in.
- **SC-007**: In tests where data goes stale, exactly one alert email is sent per stale period, and it arrives within 30 minutes of the 24-hour mark.
- **SC-008**: In tests where the email service fails, 100% of alerts are delivered once the service recovers, and none are sent after the pharmacy has updated its data.
- **SC-009**: In 100% of tested cross-pharmacy attempts (manual save, upload, feed settings, dashboard, preview), the attempt is denied and the target data is unchanged.
- **SC-010**: When a feed or the email service is unavailable, 100% of affected users still see a clear message and keep their last good data rather than an error page or lost listings.
- **SC-011**: After a successful nightly refresh, 100% of tested product changes in the drug reference (new, changed, removed) are reflected in the catalog, with removed products marked discontinued.
- **SC-012**: When the drug reference is unavailable, 100% of manual saves and imports still validate against the existing catalog, and no catalog product is lost.
- **SC-013**: Staff can find a product's catalog ID by searching the catalog in under 30 seconds.

## Assumptions

- This feature depends on accounts and verification: staff are logged in, linked to one pharmacy, and the pharmacy has a verification status.
- The standard format has a header row and one row per product with at least: Pharmafind catalog ID, stock, and price. It may carry a pharmacy identifier; if present it must match. Exact columns are for planning and for the format documentation.
- All prices are in US dollars with at most two decimal places, per the constitution's Region conventions. Stock is a whole number of zero or more, and zero means out of stock.
- CSV files are limited to 4 MB, because the hosting platform (Vercel) limits request bodies to about 4.5 MB. The row limit (for example 10,000 rows) and the allowed feed interval range (for example 15 minutes to 24 hours) are for planning to finalize.
- Pharmacies' feeds already use the standard format and catalog IDs. Non-conforming feeds are rejected, not translated.
- Staff can add listings only for products already in the Pharmafind catalog. Adding new catalog products is out of scope.
- Removing a listing is done by setting its stock to zero in this release. A separate delete is out of scope.
- Undoing or rolling back an import is out of scope; a mistake is fixed by uploading a corrected file.
- The 24-hour window for a pharmacy that has never had a successful update starts when the pharmacy is first verified.
- The stale check runs regularly (for example every 15 minutes) so an alert is sent within a short time of the 24-hour mark.
- Failed alert emails are retried about every 5 minutes.
- Staff are emailed at their account email address. In-app notifications, SMS and multiple recipients are out of scope.
- Each catalog product is one exact presentation (dosage form, strength and pack size). A listing never changes or overrides the product's presentation; a different pack size is a different catalog product.
- This feature supplies one pharmacy-level last successful update time. Consumer search shows that time on every result from the pharmacy and labels all of them out of date when it is more than 24 hours old.
- The product catalog and its nightly refresh from the drug reference are owned by this feature (User Story 6). Consumer search reads product data from this catalog.
- The time of the nightly refresh and the retry interval after a failed refresh are for planning.
- The initial release covers a single city or region, as set out in the baseline requirements.
- External systems (the POS feed, the email service) are accessed through replaceable adapters that fail gracefully, per the project constitution.

## Baseline Deviations

| Baseline source | Baseline says | This spec says | Reason | Revisit |
|---|---|---|---|---|
| docs/baseline/sequence_diagrams/seq_diagram2_p1.mmd (Option 1, manual entry) | A manual save updates the listing's last-updated time but writes no sync log, and the stale check reads only the sync log | A manual save counts as a successful update for the dashboard and the stale check (FR-003, FR-019) | Requested for this feature, so a manager who updates by hand is not wrongly told her data is stale | Planning: manual saves must also be recorded as updates for the stale check |
| docs/baseline/sequence_diagrams/seq_diagram2_p2.mmd (Part 3, stale-sync job) | The job sends an alert for every pharmacy older than 24 hours each time it runs | One alert per stale period, not repeated while the data stays stale (FR-022, FR-023) | Requested for this feature, to avoid repeated emails for the same problem | Planning: the alert needs a record of the last alert sent |
| docs/baseline/sequence_diagrams/seq_diagram2_p1.mmd (import) | A sync log records "success" for any import that gets as far as saving | A file rejected entirely or with no valid rows does not count as a successful update; an accepted file or pull counts even if no values changed (FR-019) | Keeps the dashboard honest: the time shown is when data last really changed | None |
| docs/baseline/sequence_diagrams/seq_diagram2_p1.mmd and seq_diagram1_p1.mmd (Listing `lastUpdated`); consumer 1-pager ("last updated" indicator per result) | Each listing keeps its own last-updated time, and search shows it per result | Freshness is one pharmacy-level time; every result shows the pharmacy's last update, and all its results are stale together after 24 hours (FR-019a) | Team decision: simpler for staff to understand and for consumers to read; a pharmacy is either up to date or not | None |
| docs/baseline/sequence_diagrams/seq_diagram2_p1.mmd (`storeFileCopy`, File Storage) and the data management 1-pager sizing (story 3: "Keeps a copy of the file") | Every imported file is kept in File Storage | No import history and no file copies: only the latest finished CSV and feed import summaries are kept, and a file is deleted once processed (FR-009) | Team decision (clarification 2026-11-30): staff fix mistakes by uploading a corrected file, so a history adds storage and screens without a need | None |
