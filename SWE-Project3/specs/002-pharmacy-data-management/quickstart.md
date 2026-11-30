# Quickstart: Validate Pharmacy Data Management

A run-and-validate guide for feature 002, built on the app from feature 001 in `pharmafind-app/`
(run it as in [001's quickstart](../001-pharmacy-account-verification/quickstart.md)). See
[data-model.md](./data-model.md), [contracts/openapi.yaml](./contracts/openapi.yaml) and
[contracts/csv-format.md](./contracts/csv-format.md).

## Prerequisites

- Node.js 24 LTS and npm; nothing else (all databases, files and outside systems are in-process mocks).
- One new environment variable: `FEED_SECRET` (random, 32+ characters), in `.env.local` and in Vercel.

```bash
cd pharmafind-app
cp .env.example .env.local     # set SESSION_SECRET, CODE_PEPPER, CRON_SECRET and FEED_SECRET; DEMO_MODE=true
npm install
npm run dev                    # http://localhost:3000
```

Demo data (added by this feature): a catalog of about 40 products loaded by a real refresh from the mock
drug reference; `verified.staff` with fresh listings; `verified2.staff` with an enabled feed and data 30
hours old; `pending.staff` with a few listings. All use the demo password from `.env.example`. `/demo`
gains a reference-version switch (1, 2, 3), fault toggles for the Drug Reference and POS feed, and the four
new jobs in the run-jobs list.

## Automated checks

```bash
npm run lint
npm run typecheck
npm test                  # unit, integration, contract, architecture (layer rules, scope rule, no-float-price rule)
npm run test:e2e          # Playwright incl. axe-core on every new screen and state
```

Expected: all green. The architecture tests fail on a layer violation, an unscoped repository import, a
scope created outside `guards.ts` and the system-scope call, or a float function in price code.

## Validation scenarios (each maps to a user story)

1. **Manual entry (US1)**: log in as `verified.staff`, open Listings, search the catalog for a product,
   add it with stock `12` and price `12.50`: saved, confirmed, dashboard time is now. Edit it to price
   `0.10`: shown as `0.10`. Try stock `-1`, `1.5`, `abc` and prices `0`, `3.999`, `$5`, `1,000.00`: each
   refused naming the field, nothing saved. Try a discontinued product (switch the reference to version 2
   and run the refresh job first): refused; setting stock `0` on an existing listing of a discontinued product is saved. Save the same values again: success, "no change", last update
   does not move. As `verified2.staff` (feed enabled) the editor shows the replacement warning.
2. **CSV upload (US2)**: download the template; upload a file with valid rows plus a bad price, an unknown
   ID, a negative stock, a duplicated ID and a missing value: valid rows saved; summary shows accepted and
   rejected counts and one reason per rejected row (row number and column named). Upload a wrong-header file,
   an empty file, a `.txt`, a file over 4 MB (up to about 4.5 MB the server rejects it; above that the upload screen's size check shows the same message without uploading), and a file whose `pharmacy_id` is another pharmacy's: each
   rejected entirely, nothing changed, last update unchanged. Upload a file whose values all match:
   accepted, nothing changes, last update moves. Upload a file of more than 1,000 rows: "processing" shown,
   leave the page, the summary appears on the dashboard; a second upload meanwhile is refused.
3. **POS feed (US3)**: as `pending.staff` (a pending pharmacy can manage data), open Feed, enter
   `https://pos.demo/feeds/lakeside` with interval `60`: tested, enabled. Interval `10`: refused. Use the
   bad-rows demo address: enabled, and the next pull shows accepted and rejected rows. Use the refusing and
   never-answering demo addresses: not enabled, clear message, and "unavailable" is not shown as an input
   error. Run the `pull-feeds` job from `/demo`: listings update and the last update moves. Switch the POS
   fault to unavailable, advance the clock, run the job: listings unchanged, dashboard shows the failed attempt.
   Disable the feed: pulls stop. The access key is never shown again beyond its last four characters.
4. **Dashboard and preview (US4)**: dashboard shows time, source and "Fresh". Advance the demo clock 25
   hours: "Out of date" warning in text. Rejected files and failed pulls do not move the time. Open the
   preview: each listing with stock status, price with two decimals, full presentation, Rx-only label, the
   pharmacy's one last-updated time and verified status. As `pending.staff` the preview says consumers
   cannot see the listings yet and why.
5. **Stale alert (US5)**: as above for `verified2.staff`, run `check-stale-data`: exactly one email in
   `/demo/mailbox`; run it again: none. Switch Email to unavailable first: the alert stays pending; switch it
   back, advance 6 minutes, run `retry-emails`: delivered once. Update data while an alert is pending: it is
   cancelled. Update, advance 25 hours: a new alert. A pending pharmacy never gets one.
6. **Catalog (US6)**: as staff, search by brand and by generic name and by a catalog ID: full presentation
   shown, no edit controls. Switch the reference to version 2 and run `refresh-catalog`: new, changed and
   discontinued products appear; existing listings show the new presentation and Rx status. Switch the Drug
   Reference fault to unavailable and run the job: catalog unchanged, failure recorded, retry scheduled; saves
   and uploads still validate. Not logged in: asked to log in.
7. **Isolation (all stories)**: as staff A, request staff B's import ID or file copy: 404. Call any
   admin-only or staff-data route as admin: 403; anonymously: 401. No route accepts a pharmacy ID.

## Accessibility check (Principle VII)

The e2e suite runs axe-core on every new screen and state (editor with errors and the feed warning, upload
idle/error/summary/processing/failed, imports history, feed connected and failed, dashboard fresh/out of
date/failed feed, preview verified and not verified, catalog results and empty). Then manually, using
`pharmafind-app/docs/accessibility-checklist.md` (new rows for these screens): complete scenarios 1, 2, 3
and 4 using only the keyboard; repeat with a screen reader (NVDA or VoiceOver), at 200 percent zoom and 320
px width (check the rejected-rows table and the listing table reflow); confirm fresh, out of date,
processing, failed, accepted and rejected are each stated in text.

## Vercel readiness

- Add `FEED_SECRET` to the project's environment variables. Root Directory stays `pharmafind-app`.
- `vercel.json` gains cron entries for `refresh-catalog`, `pull-feeds`, `process-imports` and
  `check-stale-data` (daily on Hobby plans; every 15 minutes needs a plan that allows it). Use the demo
  "run jobs now" button for faster demos.
- Large-file processing uses `after()` with `maxDuration = 60` on the upload route; check the limit on the
  plan in use. CSV files are limited to 4 MB for Vercel's request-body limit.
- Mock state (catalog refresh history, listings, imports, feed settings) lives per warm instance and
  resets on cold start or redeploy; the seed rebuilds the catalog and demo data.