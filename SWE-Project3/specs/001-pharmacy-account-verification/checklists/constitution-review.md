# Constitution Review: Pharmacy Accounts, Registration and Verification

**Date**: 2026-11-29 | **Constitution**: v1.3.0 | **Plan**: [plan.md](../plan.md)

Result of running the finished app against the plan's Constitution Check table.
Evidence: `npm run lint`, `npm run typecheck`, `npm test` (25 files, 277 tests), `npm run build` and
`npm run test:e2e` (38 end-to-end and axe-core tests) all pass; `npm audit` reports 0 vulnerabilities.

| Principle | Result | Evidence |
|---|---|---|
| I. Strict layered architecture | PASS | `tests/architecture/layers.test.ts` runs dependency-cruiser (layer direction) and extra isolation rules; L1 reaches the backend only through `/api/*`. |
| II. Per-pharmacy isolation | PASS | Scoped accessors need a `PharmacyScope` built only in `guards.ts`; `tests/contract/isolation.contract.test.ts`, `tests/integration/isolation.test.ts`, `tests/integration/data-layer.test.ts`; unscoped access needs an actor and is audited. |
| III. Mockable adapters | PASS | Email, License Check and Geocoding each have `port.ts` and `mock.ts` with fault injection; no test calls a real system. Drug Reference, POS feed and Directions belong to features 002 and 003. |
| IV. Graceful degradation | PASS | Geocoding down: saved "not yet confirmed", retried, approval blocked. License check down: "unavailable", decision with override reason. Email down: queued and retried (security codes only while valid). Tests: `registration`, `geocoding-retry`, `verification`, `rejection-emails`, `auth-email-degraded`. |
| V. Exact decimal pricing | N/A | This feature handles no prices. |
| VI. Tests before completion | PASS | Validation, isolation and access-rule tests per route (contract suites), degraded-behaviour tests per adapter, tests committed with the feature. |
| VII. Accessibility is core | PASS | Accessibility value reviewed by an administrator before consumers see it (FR-017c, FR-021b, FR-023a); WCAG 2.2 AA checked by axe on every page and state, keyboard-driven end-to-end runs, a contrast unit test; manual screen-reader pass defined in `pharmafind-app/docs/accessibility-checklist.md` and **still to be run by a person before sign-off**. |
| VIII. User safety | PASS | The pharmacist notice is in the root layout and appears on every page; no medicine data is shown by this feature. |

## Open items

- The manual screen-reader, zoom and target-size pass (SC-010) has not been performed by a person.
- Spec analysis findings still open (all MEDIUM or LOW): G3 (negative test for admin sign-up is included in `auth.contract.test.ts`, closed), A1 request-kind registry rule (implemented as registration, resubmission and profile_change checked; accessibility_change not), A2 injection pattern (route handlers use the composition root; services receive dependencies by constructor), A3 interpretation of "correctness over immediacy", U1 usability targets SC-001 to SC-004 are not measured.
- The interim page `src/app/(consumer)/pharmacies/page.tsx` must be removed by feature 003.
- Mock state is per server instance and resets on a cold start (documented in the README).
