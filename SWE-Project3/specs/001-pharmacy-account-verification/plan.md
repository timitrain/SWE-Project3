# Implementation Plan: Pharmacy Accounts, Registration and Verification

**Branch**: `001-pharmacy-account-verification` (no git branch; spec directory only) | **Date**: 2026-11-29 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-pharmacy-account-verification/spec.md`

## Summary

Pharmacy staff create an account (email + password, confirmed by an emailed security code), log in,
reset passwords, register one pharmacy with a license document and an accessibility answer, and see
its status (pending, verified, rejected with reason). Pre-created administrators review each request
(registry result, document, accessibility answer), approve or reject it, can revoke a verified
pharmacy, and review accessibility-only changes. Only verified pharmacies, with an
administrator-reviewed accessibility value, are visible to consumers. Staff can only reach their own
pharmacy.

Technical approach: a **demo** Progressive Web App built with **TypeScript and Next.js (App Router)**,
deployed to **Vercel** from a dedicated folder (`pharmafind-app/`). The five-layer architecture from
`docs/baseline/` is mirrored one-to-one in the source tree and enforced by an automated
dependency-rule test. Every database and external system is replaced by an in-process mock behind a
Pharmafind-owned interface: an in-memory relational-shaped data layer with per-pharmacy scoped
access, an in-memory file store, and mock Email, License Check and Geocoding adapters with fault
injection so each degraded behaviour can be demonstrated and tested. This feature also lays the
shared foundation (project scaffold, layers, access control, mock infrastructure, PWA shell) that
features 002 and 003 build on. No data translation or normalization layer exists anywhere: external
mock data already uses Pharmafind's standard format and catalog IDs, and anything non-conforming is
rejected by the validating component (Feed Import, in feature 002).

## Technical Context

**Language/Version**: TypeScript 5.x with `strict` and `noUncheckedIndexedAccess`; Node.js 20 LTS runtime (Vercel default); exact versions pinned at scaffold time.

**Primary Dependencies**: Next.js 15.x (App Router, route handlers on the Node.js runtime) and React 19; `zod` (input schemas, shared by server and client for early feedback only); `jose` (signed session tokens); Node built-in `crypto` (scrypt password hashing, HMAC, random codes); Tailwind CSS for styling. No ORM, no auth framework, no PWA plugin.

**Storage**: Mock only. In-memory repositories (relational-shaped: entities, unique keys, foreign keys, version numbers) and an in-memory file store, held in a process-wide singleton and seeded at start-up. Real relational DB with geo extension and object storage are out of scope for the demo; the repository and storage ports are shaped so they can replace the mocks later. See Complexity Tracking.

**Testing**: Vitest (unit, integration, contract), Playwright (end-to-end), `@axe-core/playwright` (automated accessibility), `dependency-cruiser` (layer rules), plus a manual accessibility checklist. All tests use the mock adapters and a controllable clock; none call an external system.

**Target Platform**: Modern browsers on desktop and mobile; installable as a PWA; hosted on Vercel (serverless Node.js functions). Server state is per warm function instance (see research R-02).

**Project Type**: Web application (single Next.js project: L1 pages, L2 route handlers, L3 logic, L4 data and adapters in one deployable).

**Performance Goals**: Page loads feel instant on a demo dataset. Status changes are visible to consumers within 1 to 2 minutes (FR-024); the public endpoint is cached for at most 30 seconds. Admin review and decision in under 3 minutes (SC-004) is a UX target, not a throughput one.

**Constraints**: Vercel request bodies are limited to about 4.5 MB, so license documents are limited to 4 MB (PDF, JPG, PNG); no persistent file system, so nothing is written to disk; no background processes, so scheduled work runs from Vercel Cron routes plus a demo "run jobs now" control; stateless sessions so authentication works on any instance; secrets only from environment variables.

**Scale/Scope**: Demo scale: a handful of seeded pharmacies and accounts, tens of requests per minute. About 14 screens (staff: 7, admin: 3, public/demo: 4), 25 REST endpoints, 3 adapters, 3 background jobs.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (second column).*

| Principle | Gate | Before research | After design |
|---|---|---|---|
| I. Strict layered architecture | Source tree mirrors L1 to L5; dependencies only in the documented direction; business rules in L3; all pharmacy data enters through Feed Import (feature 002) | PASS (approach) | PASS: `src/presentation` (L1), `src/app/api` + `src/interface` (L2), `src/logic` (L3), `src/data` (L4); rules enforced by `dependency-cruiser` test (R-01). L1 reaches the backend only over HTTP. |
| II. Per-pharmacy isolation | Every query and mutation scoped by the session-derived pharmacy; enforced at the data-access level | PASS (approach) | PASS: scoped repository handles only constructible from an authenticated session (`PharmacyScope`); no endpoint takes a pharmacy ID from staff; admin and system access is explicit and audited (data-model.md, R-05). |
| III. Mockable adapters | Interface owned by Pharmafind; mock shipped; selectable by configuration; no real calls in tests | PASS | PASS for the three adapters this feature uses (Email, License Check, Geocoding): `port.ts` + `mock.ts` each, chosen by `ADAPTER_MODE`. Drug Reference, POS feed and Directions are delivered by features 002 and 003 and are not called here. |
| IV. Graceful degradation | Bounded timeouts, typed errors at the adapter boundary, specified degraded behaviour; unavailable is not a user error | PASS | PASS: geocoding down → saved "not yet confirmed", retried, never verified without coordinates; license check down → "unavailable", admin decides with override reason; email down → user told (codes) or queued and retried (rejections). `withTimeout` and `AdapterUnavailable` vs `NoMatch` types (R-06). |
| V. Exact decimal pricing | No float prices | N/A | N/A: this feature handles no prices. Money handling arrives with feature 002. |
| VI. Automated tests before completion | Input validation, isolation and access-rule tests per feature; degraded-behaviour tests for adapters | PASS (approach) | PASS: test matrix in research R-09 and `quickstart.md`; every endpoint has validation, role and cross-pharmacy tests; each adapter has a degraded-path test. |
| VII. Accessibility is core | Reviewed accessibility value only; WCAG 2.2 AA interfaces; no colour-only info; plan states how it is tested | PASS with one recorded deviation | PASS: accessibility review designed in (data-model.md, FR-017c, FR-021b, FR-023a); WCAG 2.2 AA tested with axe-core, keyboard-only end-to-end runs and a manual screen-reader checklist (R-08). Deviation: spec 001 intentionally has no UI accessibility criteria; see Complexity Tracking. |
| VIII. User safety and informational integrity | No medical advice; persistent pharmacist disclaimer; no look-alike confusion | PASS | PASS: this feature shows no medicine data. The shared consumer layout carries the persistent disclaimer so every consumer page, including the interim public pharmacy list, has it. |

Additional constraints: HTTPS only (Vercel), JSON responses, salted password hashes with scrypt, no secrets in the repository (`.env.example` only), region conventions not exercised here. No gate is failed; two justified deviations are listed under Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/001-pharmacy-account-verification/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output
│   ├── openapi.yaml     # REST API (L1 to L2 contract)
│   └── adapter-ports.md # L3 to L4 adapter and storage interfaces
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

The deployable app lives in its own folder so Vercel's "Root Directory" can point at it. Layer
folders map to the architecture diagram; the comment on each shows its layer.

```text
pharmafind-app/
├── package.json  tsconfig.json  next.config.ts  vercel.json
├── .env.example  .dependency-cruiser.cjs  eslint.config.mjs
├── vitest.config.ts  playwright.config.ts
├── public/
│   ├── sw.js                  # app-shell-only service worker (never caches API data)
│   ├── offline.html           # offline fallback
│   └── icons/                 # PWA icons
├── src/
│   ├── app/                           # Next.js App Router
│   │   ├── layout.tsx  manifest.ts  offline/page.tsx
│   │   ├── (consumer)/pharmacies/page.tsx     # L1: interim verified-pharmacy list
│   │   ├── portal/…                           # L1: staff pages (signup, confirm, login, reset, pharmacy)
│   │   ├── admin/…                            # L1: admin pages (login, requests, request detail)
│   │   ├── demo/…                             # L1: demo mailbox and controls (DEMO_MODE only)
│   │   └── api/…/route.ts                     # L2: REST API route handlers (thin)
│   ├── presentation/                  # L1 components, forms, API client (fetch only)
│   ├── interface/                     # L2
│   │   ├── http/                      #   input validation, error mapping, origin check, rate limiting
│   │   └── access/                    #   authentication, sessions, security codes, authorization
│   ├── logic/                         # L3
│   │   ├── pharmacy/                  #   registration, verification, accessibility review, visibility
│   │   ├── notifications/             #   compose and send, retry
│   │   └── scheduler/                 #   job runner and the three jobs
│   ├── data/                          # L4
│   │   ├── db/                        #   repository ports, in-memory implementation, seed
│   │   ├── storage/                   #   file storage port and in-memory implementation
│   │   └── adapters/{email,license-check,geocoding}/   # port.ts + mock.ts (+ fault injection)
│   ├── shared/                        # cross-cutting, no layer: clock, ids, errors/result, logger with redaction, config
│   └── composition/container.ts       # wires ports to implementations; imported only by L2 and cron routes
└── tests/
    ├── unit/  integration/  contract/  e2e/  a11y/
    └── architecture/layers.test.ts    # dependency-cruiser rules as a test
```

**Structure Decision**: One Next.js project in `pharmafind-app/`, with layer folders under `src/`
that match the baseline architecture diagram. Features 002 and 003 add folders under the same layers
(for example `logic/feed-import`, `logic/search`, `data/adapters/drug-reference`) without moving
anything. The L1 to L2 boundary is a real HTTP boundary (pages call `/api/*` through
`src/presentation/api-client`), and Server Components never import from `logic` or `data`.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Principle VII: spec 001 states no accessibility acceptance criteria for its screens (the amendment covers only the accessibility-value review) | Team decision on 2026-11-29: keep the spec free of WCAG criteria. The plan still builds and tests every screen to WCAG 2.2 AA (R-08) so the principle's substance is met | Adding criteria to the spec was declined by the team; skipping accessibility testing would break the principle itself. Revisit if reviewers require the text in the spec |
| Constitution "Data stores": relational storage with geo support and File Storage replaced by in-memory mocks | The project is a demo; the user requires mocks of all databases and external systems, and Vercel functions have no persistent disk | A real Postgres/PostGIS and object store need hosting, secrets and cost that the demo scope excludes. Repository and storage ports are relational-shaped, so a real implementation can replace the mocks later without touching L2 or L3 |
