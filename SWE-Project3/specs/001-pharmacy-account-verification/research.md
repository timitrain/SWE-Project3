# Phase 0 Research: Pharmacy Accounts, Registration and Verification

All items from the Technical Context are resolved here; no `NEEDS CLARIFICATION` remains. Each entry
gives the decision, the rationale and the alternatives considered.

## R-01: How to enforce the five-layer architecture in a single Next.js project

- **Decision**: Mirror the layers as folders (`presentation`, `app/api` + `interface`, `logic`, `data`) and enforce the dependency direction with `dependency-cruiser` rules, run as a Vitest test (`tests/architecture/layers.test.ts`) and in lint. Rules: `presentation` and `app/**/page.tsx` may import only `presentation`, `shared` and the HTTP API client; `interface` may import `logic` and, for authentication and access control only, `data/db` account and security-code ports; `logic` may import `data` ports and `shared`; `data` may import only `shared`; nothing imports upward; `composition` is imported only by route handlers and cron routes. The L1 to L2 boundary is real HTTP: pages call `/api/*`, and Server Components never import `logic` or `data`.
- **Rationale**: Constitution Principle I forbids layer skipping and upward calls. A folder convention alone drifts; an automated rule makes a violation a failing test (Principle VI).
- **Alternatives**: ESLint `no-restricted-imports` only (weaker, no transitive checks); separate npm workspaces per layer (stronger isolation but heavy for a demo and awkward on Vercel); letting Server Components call logic directly (faster but breaks L1 to L2).

## R-02: Mock database and Vercel's serverless runtime

- **Decision**: In-memory repositories behind relational-shaped ports, held in a `globalThis` singleton created by `composition/container.ts` and seeded deterministically at start. Sessions are stateless signed tokens so login works on any instance. Document that mock state (accounts created after seed, mailbox, uploaded files) lives per warm instance and resets on cold start or redeploy, and provide a "Reset demo data" control. The `vercel.json` pins one region and the app is configured with `maxDuration` defaults.
- **Rationale**: The user requires mock databases and a Vercel-ready folder. Vercel functions have no persistent disk, so SQLite files or JSON files would silently fail or be lost. Real hosted databases are out of scope and would need secrets and cost.
- **Alternatives**: SQLite file (not writable or shared on Vercel); Vercel KV/Postgres (requires interacting with Vercel and secrets); sealing all state in cookies (size limits, unsafe). Residual risk: during a live demo a cold start can wipe newly created accounts; mitigated by seeded demo accounts for every role and status, and by the documented reset control.

## R-03: Authentication, passwords and sessions

- **Decision**: Email plus password. Passwords hashed with Node `crypto.scrypt` (N=2^15, r=8, p=1, 16-byte random salt, 64-byte key, parameters stored with the hash, constant-time comparison). Sessions are signed JWTs (`jose`, HS256, secret from `SESSION_SECRET`) in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie with a 2-hour lifetime. The token carries only `accountId`, `role` and `sessionVersion`; the account is re-read on every request, the `sessionVersion` is compared (a password reset increments it, which logs out all sessions), and the pharmacy is looked up from the account link, never read from the token or the request. Mutating endpoints require `Content-Type: application/json` or multipart plus a same-origin `Origin` check (CSRF defence). Login failures return one generic message and equal work for unknown and known emails.
- **Rationale**: FR-003, FR-009, constitution "salted hashes from a vetted algorithm". scrypt is built into Node, so there is no native module to break on Vercel (bcrypt and argon2 packages ship native binaries). Stateless tokens suit serverless (R-02).
- **Alternatives**: NextAuth/Auth.js (large surface and awkward for emailed-code and role rules); argon2 (native build risk); server-side session table (lost on cold start).
- **Accepted trade-off**: The spec requires sign-up to refuse an already-registered email (scenario 1.6), which reveals that an email exists. This is accepted as specified and is limited by rate limiting (R-04).

## R-04: Security codes and rate limiting

- **Decision**: Six-digit numeric codes from `crypto.randomInt`, stored only as an HMAC (keyed by `CODE_PEPPER`), valid 15 minutes, single use, five wrong guesses then the code is burned; issuing a new code invalidates earlier ones for that purpose. Login: five consecutive failures lock the account for 15 minutes. A `RateLimiter` port (in-memory sliding window, keyed by email and by IP) bounds sign-up, code requests, code guesses and logins. All counts and windows are configuration values, so tests can use small ones.
- **Rationale**: FR-005 and FR-006 and the spec assumptions (15 minutes, five failures). A six-digit code with a five-guess limit keeps guessing odds negligible.
- **Alternatives**: Longer alphanumeric codes (worse to type on a phone); magic links (the spec says security codes).

## R-05: Enforcing per-pharmacy isolation at the data-access level

- **Decision**: Pharmacy-owned data (pharmacies, verification requests, license documents, notifications about a pharmacy) is reached only through scoped accessors. A `PharmacyScope` value can only be created by `interface/access` from an authenticated staff session; the scoped accessor methods take no pharmacy ID, they use the scope. Admin and system access goes through a separate `UnscopedAccess` accessor that requires an explicit actor (`admin:<id>` or `system:<job>`) and writes an audit entry for each use. Raw repositories are not exported outside `data/db` and `composition`. Cross-pharmacy attempts return 404 (indistinguishable from nonexistent, FR-025). Staff routes have no pharmacy ID in the path or body; document downloads take a document ID that is checked against the scope.
- **Rationale**: Constitution Principle II requires enforcement that new endpoints cannot bypass by forgetting a filter. Making the unscoped path hard to reach and auditable satisfies "explicit and auditable".
- **Alternatives**: Filtering in each service (easy to forget); row-level security (requires a real database; the ports are shaped to allow it later).

## R-06: Adapter ports, mocks, fault injection and timeouts

- **Decision**: Each adapter has `port.ts` (interface, owned by Pharmafind, with typed results) and `mock.ts`. A `config.adapterMode` (default `mock`) chooses implementations in `composition`. Calls pass through `withTimeout` (default 3 s) and return a discriminated result: `ok`, `no_match` (a negative answer) or `unavailable` (timeout or failure). `unavailable` is never reported to a user as an input error (Principle IV). Mocks support fault injection (`none`, `unavailable`, `slow`) set from environment or the demo control, so degraded paths can be shown and tested.
  - **License Check mock**: a small seeded registry; a known license number returns `found`, any other `not_found`; fault mode returns `unavailable`.
  - **Geocoding mock**: a seeded table of addresses in one fictional city with coordinates; a listed address returns coordinates, any other `no_match`; fault mode returns `unavailable`. Comparison is on trimmed, case-insensitive text; there is no address normalization or translation layer.
  - **Email mock**: appends messages to an in-memory outbox shown at `/demo/mailbox`; fault mode makes `send` fail. A failed send leaves the notification pending for the retry job (about every 5 minutes); security-code mail stops being retried when its code expires or is replaced, and the user is told at once.
- **Rationale**: Principles III and IV; the architecture notes that adapters can be replaced by mocks. Demo audiences need to trigger failures on demand.
- **Alternatives**: Library mocking in tests only (nothing for the live demo); random failures (not reproducible).

## R-07: License document upload and storage

- **Decision**: `multipart/form-data` handled by the route handler. Accepted types PDF, JPEG, PNG (checked by file signature, not just name or declared type); maximum 4 MB, because Vercel serverless request bodies are limited to about 4.5 MB (the spec's 10 MB example is finalized at 4 MB). Files are stored by the `FileStorage` port (in-memory mock) under an opaque generated path; the original name is stored only as metadata and sanitized for display. Documents are streamed back only to administrators and the owning pharmacy's staff, with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`. A failed registration deletes any stored file (FR-013).
- **Rationale**: FR-011 and FR-027; Vercel's body limit is a hard constraint. **Cross-feature note**: feature 002's CSV limit (spec example 5 MB) must also be at most 4 MB on this platform, or the CSV path needs a different upload method; flag this when planning feature 002.
- **Alternatives**: Direct-to-blob uploads (needs a Vercel service and secrets); trusting the declared MIME type (spoofable).

## R-08: Accessibility testing approach (Principle VII)

- **Decision**: Every screen is built to WCAG 2.2 Level AA using native elements first (labels bound to inputs, fieldsets, real buttons and tables, headings in order, `aria-live` regions for status changes, focus moved to error summaries). Status is always text (for example "Verification status: Pending") and never colour, icon or position alone. Testing: (1) `@axe-core/playwright` runs on every page and state in the end-to-end suite and fails the build on any violation; (2) keyboard-only end-to-end flows for sign-up, registration, admin decision and password reset; (3) a manual checklist before sign-off covering a screen reader (NVDA or VoiceOver), 200 percent zoom and reflow at 320 px, and target size and focus visibility; (4) contrast is checked from the design tokens in a unit test. The accessibility-value review (FR-017c, FR-021b, FR-023a) is designed in the data model: consumers read only `accessibilityReviewed`.
- **Rationale**: The constitution requires WCAG 2.2 AA on all interfaces and a stated test approach, and spec 001 states them in FR-030 and SC-010.
- **Alternatives**: Axe only (misses keyboard and screen-reader problems); manual only (not repeatable).

## R-09: Test strategy and the Principle VI matrix

- **Decision**: Layers of tests, all against mocks and a controllable `Clock`:
  - **Unit** (`logic`, `interface/access`): validation, state transitions, code and password rules.
  - **Integration** (`logic` + `data`): registration, decisions, revocation, accessibility review, jobs, adapter degradation, concurrency (`Promise.all` of two admin decisions: exactly one wins).
  - **Contract** (route handlers called with `Request` objects): one file per endpoint group, each with (a) input validation cases (missing, malformed, out of range, boundary), (b) access-rule cases for anonymous, staff, admin and unverified-pharmacy states, (c) cross-pharmacy denial and identifier-guessing cases, (d) the contract in `contracts/openapi.yaml`.
  - **Architecture**: layer rules (R-01) and "no unscoped repository import" rule.
  - **End-to-end**: Playwright for the six user stories plus axe (R-08).
- **Rationale**: Principle VI requires validation, isolation and access-rule tests plus degraded-behaviour tests for adapter-using features, committed with the feature. Calling handlers directly keeps the contract suite fast.
- **Alternatives**: E2E only (slow, poor failure locality).

## R-10: PWA shell

- **Decision**: `app/manifest.ts` (name, short name, icons, `display: standalone`, theme), a hand-written `public/sw.js` registered from the root layout, caching only the static app shell and an `offline.html` fallback; it never caches `/api/*` responses or any page showing account or pharmacy data. The offline page tells the visitor the app is offline and shows no data (this also satisfies feature 003's rule that no earlier stock results are shown offline).
- **Rationale**: Installable on mobile without a plugin dependency; Next.js App Router plugins for PWAs are unreliable or unmaintained, and a small worker is easy to audit.
- **Alternatives**: `next-pwa` (unmaintained for App Router), Serwist (capable but more moving parts than a shell-only worker needs).

## R-11: Scheduling background work on Vercel

- **Decision**: A `logic/scheduler` job runner with three jobs: purge unconfirmed accounts older than 24 hours (FR-001a), retry address geocoding for "not yet confirmed" pharmacies (about every 15 minutes), and retry pending rejection and revocation emails (about every 5 minutes). Jobs are exposed to Vercel Cron as `GET /api/cron/[job]` requiring `Authorization: Bearer <CRON_SECRET>`; `vercel.json` declares the schedules. Because Vercel Cron on a free plan runs at most daily, the demo also has `POST /api/demo/jobs/run` and a button on the demo controls page, and every job is a pure function of the `Clock` and repositories so tests run it directly. The job table in the data model records last and next run.
- **Rationale**: Serverless has no resident worker. The architecture's "Job Scheduler and Background Worker" is realised as scheduled entry points plus the runner.
- **Alternatives**: A long-lived in-process timer (stops when the instance sleeps); external queue (out of scope).

## R-12: Concurrency ("exactly one decision wins", FR-029)

- **Decision**: Each verification request and pharmacy carries a `version`. The decision operation is a single atomic compare-and-set in the repository: it applies only if the request is still `pending` at the expected version; otherwise it returns a `conflict`, mapped to HTTP 409 with the existing decision. The in-memory implementation performs the check and write synchronously inside one critical section; a real database would use a conditional update.
- **Rationale**: Gives a testable guarantee now and carries over to a real database.
- **Alternatives**: Locks in the service (not portable); last write wins (violates the spec).

## R-13: Demo-only surfaces

- **Decision**: The demo mailbox (to read security codes), the clock control, fault injection, "run jobs now" and "reset data" exist only when `DEMO_MODE=true`; each `/api/demo/*` route returns 404 otherwise. Seeded accounts use documented demo passwords listed in the quickstart and loaded from the seed, never real credentials. The mailbox shows mock emails only.
- **Rationale**: A demo cannot send real email, so a viewer needs a way to read the code. Gating keeps these surfaces from existing in a non-demo deployment.
- **Alternatives**: Printing codes in server logs (not visible on Vercel to the audience, and logs must not hold codes, Principle IV).

## R-14: Standard data format assumption (no translation layer)

- **Decision**: No parsing, translation or normalization layer is created anywhere in the app. Mocks for POS feeds and the drug reference (features 002 and 003) are written directly in Pharmafind's standard format and catalog IDs; incoming data is only validated by Feed Import, and non-conforming data is rejected. For this feature the equivalent is that the license-registry and geocoding mocks return Pharmafind's own typed results, and the adapter ports expose no "raw" or vendor-shaped types.
- **Rationale**: The team's explicit assumption, the architecture notes and the constitution's feed contract.
- **Alternatives**: An anti-corruption mapping layer (rejected by the team to keep the demo small).

## R-15: Logging and observability

- **Decision**: A small structured logger in `shared` with a redaction list (passwords, codes, tokens, email bodies, file contents) and account identifiers logged as short hashes. Each request gets a correlation ID returned in an `X-Request-Id` header. Adapter failures log the adapter name, operation, failure type and duration only.
- **Rationale**: Principle IV (adapter failures logged with context but without secrets or personal data) and FR-009.
- **Alternatives**: Plain `console.log` (leaks easily); a vendor logging service (out of scope).

## R-16: Framework and tooling versions

- **Decision**: Next.js 16.x (the Active LTS line; 15.x reached end of support on 21 Oct 2026) with the App Router, React 19, TypeScript 5.x, Node.js 24 LTS, Vitest, Playwright, Tailwind CSS, ESLint with the Next config. Versions are pinned (exact) in `package.json` and `package-lock.json` at scaffold time; later features stay on the same major unless the constitution's technology stack is amended. Route handlers declare `export const runtime = 'nodejs'` and `dynamic = 'force-dynamic'` where needed.
- **Rationale**: Stable, Vercel-native, matches the team's mandate (TypeScript and Next.js).
- **Alternatives**: Pages Router (legacy), a separate API server (more to deploy).
