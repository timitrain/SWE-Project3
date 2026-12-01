# Constitution Review: Pharmacy Data Management (feature 002)

**Date**: 2026-11-30 | **Reviewed against**: `.specify/memory/constitution.md` v1.3.0 | **Plan**: [plan.md](../plan.md)

## Verification results (run in `pharmafind-app/`)

| Check | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean |
| `npm test` (Vitest) | 44 files, 568 tests passing (feature 001 had 277) |
| `npm run build` | Succeeds; 15 new API operations and 6 new pages in the route list |
| `npm run test:e2e` (Playwright, desktop and mobile, axe-core) | 64 tests passing |
| `npm audit` | 0 vulnerabilities |

## Principles

| # | Principle | Result | Evidence |
|---|---|---|---|
| I | Strict layered architecture | PASS | Feed Import, listing, catalog, freshness and stale-alert rules are in `src/logic`; routes only validate the request shape, authenticate and call L3; L1 uses HTTP only. dependency-cruiser passes, plus a rule that only `logic/feed-import` imports the CSV reader (`tests/architecture/layers.test.ts`). The "update cancels a pending alert" rule is in L3 (`StaleAlertService.cancelPending`), not in the repository (analysis finding C1). |
| II | Per-pharmacy isolation | PASS | New data is reached only through `PharmacyDataAccess` (every method takes a `PharmacyScope`); no new route takes a pharmacy ID (`tests/architecture/route-guards.test.ts` scans for it); other pharmacies' imports return the same 404 as a missing one; system jobs obtain a scope through an audited `system:` call that admins cannot use (`tests/integration/data-layer.test.ts`, `tests/contract/isolation.contract.test.ts`, `tests/integration/feed-pull.test.ts`). A file naming another pharmacy is rejected entirely. |
| III | Mockable adapters | PASS | `DrugReferenceAdapter` and `PosFeedAdapter` have `port.ts` + `mock.ts`; the POS connection carries the pharmacy (one-to-many); no test calls a real system (`tests/unit/data/adapters.test.ts`). |
| IV | Graceful degradation | PASS | Drug reference unavailable, slow or invalid keeps the catalog and schedules a retry in 60 minutes (`tests/integration/catalog-refresh.test.ts`); feed unavailable, slow, refused or non-conforming keeps listings and shows a failed attempt (`feed-pull.test.ts`); email down keeps the stale alert pending and retried (`stale-alerts.test.ts`). Unavailable is worded as a connection problem, never as an input error. |
| V | Exact decimal pricing | PASS | Integer cents with a strict parser (`src/shared/money.ts`); round-trip test over every price from 0.01 to 99,999.99; architecture test forbids `parseFloat`, `toFixed`, `Math.round` and `Number(` in price code; JSON numbers for price are refused. |
| VI | Mandatory tests | PASS | Input validation (price, stock, file and row rules, feed address and interval), isolation (listings, imports, feed, dashboard, preview, jobs), access rules (anonymous 401, admin 403, no pharmacy 409, pending, verified and rejected pharmacies), degraded behaviour for both new adapters and email, concurrency and all-or-nothing import. |
| VII | Accessibility | PASS (automated); manual pass pending | axe-core on every new page and state, keyboard-driven flows, 320 px reflow test, state labels as text (Fresh, Out of date, Accepted, Rejected, Failed, Discontinued), scroll regions are keyboard-focusable. The manual screen-reader pass is written as section F of `pharmafind-app/docs/accessibility-checklist.md` and has **not** been run by a person. |
| VIII | User safety and integrity | PASS | A listing stores only stock and price; presentation and the Rx label always come from the catalog; the preview shows both; catalog "general information" is neutral text; the persistent disclaimer is in the shared layout. |

## Fixed during implementation

- The 320 px reflow test found that text meant only for screen readers inside table cells made the page scroll sideways, and that scrollable table regions were not reachable by keyboard. Both are fixed (`relative overflow-x-auto` regions with `role="region"`, a label and `tabIndex=0`).
- A long pharmacy ID on the CSV page overflowed at 320 px; it now wraps.
- The dashboard end-to-end test moves the demo clock 25 hours, which also expires the 2-hour demo session; the test logs in again.
- Validation errors are HTTP 422 (as in feature 001); `contracts/openapi.yaml` now says 422 instead of 400.

## Open items

1. **Manual accessibility pass** (screen reader, 200 percent zoom, target size): not done by a person, so SC-for-accessibility is not signed off.
2. **Usability timings** SC-001, SC-004, SC-006 and SC-013 are not measured with people; SC-002 (1,000 and 10,000 rows) is covered by `tests/integration/import-performance.test.ts`.
3. **Stale-alert timing (SC-007)** is tested with the 15-minute check; on Vercel Hobby the cron entries run daily, so the 30-minute timing holds only with a plan that allows frequent cron or via the demo "run jobs" buttons.
4. **Mock state per instance**: catalog, listings, imports and feed settings live in memory per warm Vercel instance and reset on a cold start; use the seeded data and the demo reset control.
5. **Quickstart walk-through**: the scenarios of `quickstart.md` are exercised by the Playwright and Vitest suites against the production build with the e2e environment; a person has not walked them through in dev mode.
6. **Feature 003** must reuse `src/logic/listings/consumer-view.ts` and `CatalogRepository`, and still has to remove the interim `src/app/(consumer)/pharmacies/page.tsx`.
