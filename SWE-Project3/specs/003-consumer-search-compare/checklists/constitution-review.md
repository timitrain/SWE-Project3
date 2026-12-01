# Constitution review: 003 Consumer search and compare

Run on branch `implement-spec-3`, from `pharmafind-app/`. Nothing is committed.

## Final run

| Check | Result |
|---|---|
| `npm run lint` | PASS (no errors or warnings) |
| `npm run typecheck` | PASS |
| `npm test` (Vitest) | PASS: 60 files, 747 tests |
| `npm run build` | PASS |
| `npm run test:e2e` (Playwright, includes axe-core) | PASS: 98 tests |
| `npm audit` | PASS: 0 vulnerabilities (nothing to upgrade) |

## Principles

| # | Principle | Result | Evidence |
|---|---|---|---|
| I | Layered architecture | PASS | dependency-cruiser rules, including `geo-only-in-search-and-listings`; `tests/architecture/layers.test.ts` and `route-guards.test.ts` (public routes import only the composition root and apply `limitPublic`). |
| II | Per-pharmacy isolation | PASS | Consumers read only a public, read-only projection of verified pharmacies; `public-directory.test.ts`, `search-visibility.test.ts`, `consumer-access.contract.test.ts` (the same answer with or without a staff or admin cookie; no private field in any body). |
| III | Mockable adapters | PASS | Directions adapter (port, mock, fault modes) and the geocoding mock extended; `adapters.test.ts`; the adapter is never called by search, compare or details (`directions.test.ts`). |
| IV | Graceful degradation | PASS | `search-degraded.test.ts`, `us6-degraded.spec.ts`: geocoding down gives alphabetical results with a notice; directions down gives the address; offline clears every result. |
| V | Exact decimal prices | PASS | Integer cents and `formatPrice`; the price scan in `layers.test.ts` covers `logic/search`; `result-lines.test.ts` (12.50, 0.10, 19.99). |
| VI | Mandatory tests | PASS | Tests written first for every story: integration, contract, e2e and axe for US1 to US6. |
| VII | Accessibility | PASS (automated); manual pass open | axe-core on every consumer state at desktop and 320 px; focus on each view's heading; labelled checkboxes; a real comparison table; status always text. |
| VIII | User safety | PASS | Pharmacist notice on every view (`all-pages.spec.ts`); prescription label; "Likely out of date" after 24 hours; reviewed wheelchair value only; different medicines never compared (`compare.test.ts`). |

## Problems found and fixed during the build

- Distance rounding tripped the price scan: moved into `geo.ts`, which is excluded from the scan.
- `public-limits.ts` imported from composition: replaced with structural types.
- The browser Back button reloaded the page because `pushState` replaced Next's own history state: Next's keys are now kept and only the view name is added (`location-privacy.test.ts` checks this).
- The compare checkbox now updates at once and is undone if the server refuses.
- Lint found a ref read during render in `SearchApp.tsx`: now computed from state.
- Seed changes (two new pharmacies, one pending request) required updating the stale-alert, feed-import and admin tests; the interim route's tests were replaced by search tests.
- Old e2e tests that called the deleted `GET /api/public/pharmacies` now use `POST /api/public/search`.

## Open items

1. **Manual accessibility pass not run by a person**: section G of `pharmafind-app/docs/accessibility-checklist.md` (screen reader, 200% zoom, location permission prompt) still needs a tester and sign-off.
2. **SC-003** (timed walkthrough with people) and **SC-009** (comparison and details timing) were not measured with people. SC-001 (300 pharmacies) is covered by a generated-data test.
3. **SC-002** (availability) is a hosting property and was not measured here.
4. **Mock state is per Vercel instance**: the in-memory database and mocks are not shared between instances.
5. **npm audit**: no findings, so there is nothing to record.
6. **Quickstart walk-through (T088)**: every scenario was exercised by the automated e2e tests against the Playwright web server with the `.env.example` values; nobody has stepped through it by hand in the browser. One wording change: the comparison button is "Take out", not "Remove" (quickstart updated).
7. **Directions from a typed address**: when the route origin is only typed text, the mock cannot apply its transit distance limit (an e2e run with a typed far address got a transit route). The tests for that limit use browser coordinates. A real service would decide this itself.
