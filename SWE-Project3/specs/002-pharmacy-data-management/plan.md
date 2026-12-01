# Implementation Plan: Pharmacy Data Management

**Branch**: `002-pharmacy-data-management` (no git branch; spec directory only) | **Date**: 2026-11-29 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-pharmacy-data-management/spec.md`

## Summary

Staff of a pharmacy keep stock and price current in three ways (manual entry, CSV upload, an automatic
POS feed they connect and test), see a dashboard with the last successful update and a consumer preview,
and are emailed once when verified data goes stale. Pharmafind keeps its own read-only product catalog,
loaded from the external drug reference and refreshed nightly.

Technical approach: **extend the existing `pharmafind-app/`** (feature 001's Next.js 16 PWA); no new
project and no stack change. Everything new reuses 001's foundations: the composition container,
`PharmacyScope` and scoped accessors, the `port.ts` + `mock.ts` adapter pattern with fault injection,
the job runner and cron routes, the notification outbox and the demo controls. New pieces:

- **L3 Feed Import** (`logic/feed-import`): the single entry for CSV uploads and feed pulls (constitution
  Principle I). It is the only place that validates incoming data: whole-file checks, then row checks.
  Non-conforming data is rejected, never fixed or translated.
- **L3 listings, catalog, dashboard, feed-settings and stale-alert services**, with scoped (isolated) L4
  accessors for listings, imports, sync records and feed settings.
- **Two new adapters**: Drug Reference and POS Feed Connector (one-to-many pharmacies), each with a mock
  in Pharmafind's standard format and fault injection.
- **Exact prices**: integer cents with a strict decimal-string parser; no floating-point anywhere on a
  price path, checked by an automated test.
- **Three new jobs**: nightly catalog refresh, feed pulls and stale-data check (every CSV is processed within its upload request, so there is no import-processing job);
  failed alert emails are retried by 001's existing email retry job.

Feature 001 entities (Account, Pharmacy, Notification, ScheduledJob, AuditEntry) are referenced, not
redefined; the few additive changes to them are listed in [data-model.md](./data-model.md).

## Technical Context

**Language/Version**: TypeScript 5.9 strict on Node.js 24 LTS (unchanged from 001).

**Primary Dependencies**: Next.js 16.4.6 App Router and React 19.3.1, `zod` 4, `jose`, Tailwind 4 (all from 001). **No new runtime dependency**: CSV is read by a small strict reader inside Feed Import (the format is fixed and has no quoting, see R-02), and feed credentials are protected with Node `crypto` (AES-256-GCM). `after()` from `next/server` runs the background part of large imports (R-05).

**Storage**: Mock only, as in 001. New in-memory tables (catalog products, catalog refreshes, listings, imports, sync records, feed settings, stale alerts) behind relational-shaped ports; CSV files are never stored, only read from the request (no file copies or import history, FR-009).

**Testing**: Vitest (unit, integration, contract, architecture), Playwright and `@axe-core/playwright` (e2e and accessibility), all against mock adapters and the demo clock. No test calls an external system.

**Target Platform**: Vercel serverless (unchanged). Per-instance mock state (001 R-02) applies to the new tables too.

**Project Type**: Web application, one Next.js project (unchanged).

**Performance Goals**: Every file up to the 10,000-row limit is processed within its upload request; a 1,000-row file shows its summary in under 1 minute and a 10,000-row file in under 1 minute (SC-002); catalog search returns in under 1 second at demo scale.

**Constraints**: Request bodies about 4.5 MB on Vercel, so CSV files are at most 4 MB (decision R-01); no background workers, so every CSV is processed inside its upload request (R-05) and scheduled work runs from job entry points; Vercel Hobby cron runs at most daily, so the demo "run jobs now" control drives the faster schedules; no secrets in the repository; one new environment variable, `FEED_SECRET`.

**Scale/Scope**: Demo scale: a few pharmacies, a catalog of about 40 products, files up to 10,000 rows. About 6 new staff screens, 15 new REST operations, 2 new adapters, 4 new jobs.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (second column).*

| Principle | Gate | Before research | After design |
|---|---|---|---|
| I. Strict layered architecture | Business rules (feed validation, notification policy) in L3; one Feed Import entry for CSV and feed; no upward calls | PASS (approach) | PASS: Feed Import, listing, catalog, dashboard and alert rules are in `src/logic`; L2 routes only validate the request shape, authenticate and call L3; L1 uses HTTP only. System jobs reach L4 only through ports. dependency-cruiser rules extended for new folders (R-12). No new dependency edge. |
| II. Per-pharmacy isolation | Every query and mutation scoped from the session; no client-supplied pharmacy ID; unscoped access explicit and audited; Feed Import rejects mismatched pharmacy | PASS (approach) | PASS: new `PharmacyDataAccess` methods take only a `PharmacyScope`; routes have no pharmacy ID; a feed pull obtains a scope through an audited `system:` actor call (R-06), so it uses the same scoped path as a staff upload; files with another `pharmacy_id` are rejected entirely. |
| III. Mockable adapters | Interface owned by Pharmafind; mock shipped; chosen by configuration; POS connector one-to-many; no real calls in tests | PASS | PASS: `DrugReferenceAdapter` and `PosFeedAdapter` (`port.ts` + `mock.ts`, connection carries the pharmacy). Email reused. Directions stays with 003. |
| IV. Graceful degradation | Bounded timeouts, typed results, "unavailable" is not a user error; failed feed or refresh keeps last good data | PASS | PASS: drug reference down or invalid → catalog unchanged, failure recorded, retried (R-04); feed down or non-conforming → listings unchanged, failure shown on the dashboard (R-07); email down → alert pending and retried every 5 minutes; all with timeouts via `callAdapter`. |
| V. Exact decimal pricing | No floats; lossless API; scale 2; reject, never round | PASS (approach) | PASS: price is integer cents, strict parser, decimal strings in API and CSV, exactly two decimals on display; an architecture test forbids float helpers in price code (R-03). |
| VI. Mandatory tests | Input validation, isolation, access rules, degraded-behaviour tests, committed with the feature | PASS (approach) | PASS: test matrix in R-13 and `quickstart.md`; every new endpoint has validation, role and cross-pharmacy cases; each adapter and the stale email have degraded-path tests. |
| VII. Accessibility | WCAG 2.2 AA; no information by colour alone; stale and freshness rules; plan states how it is tested | PASS | PASS: FR-036; fresh, stale, failed, accepted and rejected states are text; one pharmacy-level freshness time; tested by axe on every screen and state, keyboard-only e2e flows and an extended manual checklist (R-11). |
| VIII. User safety and integrity | Presentation never overridden; pharmacy data kept apart from general product data; Rx labelled; no medical advice | PASS | PASS: a listing stores only stock and price; presentation and Rx status are always read from the catalog (FR-035); the preview shows the Rx label and presentation; catalog "general information" is informational text only, with the persistent disclaimer. |

Additional constraints: HTTPS and JSON, prices USD with 2 decimals (rejected if more), feed contract (standard format, catalog IDs, no translation), secrets from environment variables only. No gate is failed. One justified deviation is listed under Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/002-pharmacy-data-management/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output
│   ├── openapi.yaml     # REST API (L1 to L2 contract) for the new endpoints
│   ├── adapter-ports.md # Drug Reference and POS Feed ports, Feed Import port, new repository ports
│   └── csv-format.md    # Pharmafind standard CSV format (also shown to staff in the portal)
├── checklists/
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

New and changed files inside the existing `pharmafind-app/` tree (paths from 001's plan; `+` new, `~` changed):

```text
pharmafind-app/
├── vercel.json                                   # ~ four new cron entries
├── .env.example                                  # ~ FEED_SECRET
├── src/
│   ├── app/
│   │   ├── portal/pharmacy/
│   │   │   ├── data/page.tsx                     # + L1 dashboard (last update, feed status, latest CSV and feed import summaries)
│   │   │   ├── listings/page.tsx                 # + L1 listing editor
│   │   │   ├── imports/page.tsx                  # + L1 CSV upload and summary
│   │   │   ├── feed/page.tsx                     # + L1 feed setup
│   │   │   ├── preview/page.tsx                  # + L1 consumer preview
│   │   │   └── catalog/page.tsx                  # + L1 catalog search (read-only)
│   │   └── api/                                  # L2 route handlers (thin)
│   │       ├── catalog/route.ts  catalog/[catalogId]/route.ts           # +
│   │       └── pharmacy/{listings,dashboard,preview,feed,imports}/…     # +
│   │       └── demo/reference/route.ts                                  # + demo: switch mock reference version
│   ├── presentation/forms/                       # + ListingEditor, ImportUpload, ImportSummary, FeedSetup, Dashboard, Preview, CatalogSearch
│   ├── interface/http/                           # ~ multipart CSV reader (size and type check only), money-string schemas
│   ├── logic/                                    # L3
│   │   ├── feed-import/                          # + csv-format.ts, row-validation.ts, feed-import-service.ts, import-processor.ts
│   │   ├── listings/                             # + listing-service.ts, consumer-view.ts (shared with 003)
│   │   ├── catalog/                              # + catalog-service.ts, refresh-service.ts
│   │   ├── feed/                                 # + feed-settings-service.ts, feed-puller.ts
│   │   ├── freshness/                            # + dashboard-service.ts, stale-alert-service.ts
│   │   ├── notifications/                        # ~ stale-alert email, send-guard hook
│   │   └── scheduler/jobs/                       # + refresh-catalog, pull-feeds, check-stale-data
│   ├── data/                                     # L4
│   │   ├── db/                                   # ~ ports.ts, entities.ts, memory/* (new tables), seed.ts
│   │   └── adapters/{drug-reference,pos-feed}/   # + port.ts, mock.ts, fixtures
│   ├── shared/                                   # + money.ts (cents parser/formatter); ~ config.ts, errors
│   └── composition/container.ts                  # ~ wire new services, adapters and jobs
└── tests/                                        # unit, integration, contract, architecture, e2e, a11y: new files per area
```

**Structure Decision**: Extend plan 001's tree in place. Each new folder sits in the layer the
architecture documents assign it (Feed Import, Product Catalog and Listings, Notification and the job
runner in L3; Drug Reference and POS connector adapters, File Storage and the database in L4). Nothing is
moved. 003 reuses `logic/listings/consumer-view.ts` so the staff preview and consumer search cannot
disagree, and reads the catalog through the same ports.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Constitution "Data stores" (relational storage, File Storage) replaced by in-memory mocks | Same demo justification as plan 001: the user requires mocks of all databases; Vercel has no persistent disk | A real database and object store need hosting and secrets the demo excludes; the ports are relational-shaped so a real implementation can replace the mocks |
| `PharmacyScope` may also be obtained by system jobs (through an audited `system:` actor call), not only in `guards.ts` | Feed pulls run with no session but must use exactly the staff upload path and its isolation guarantees (R-06) | A separate unscoped write path for jobs would duplicate Feed Import's saving code and could bypass the scope checks |
