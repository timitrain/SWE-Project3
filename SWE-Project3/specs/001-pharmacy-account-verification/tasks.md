---

description: "Task list for Pharmacy Accounts, Registration and Verification"
---

# Tasks: Pharmacy Accounts, Registration and Verification

**Input**: Design documents from `/specs/001-pharmacy-account-verification/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/openapi.yaml, contracts/adapter-ports.md, quickstart.md

**Tests**: REQUIRED. Constitution Principle VI forbids marking a feature complete without automated tests for input validation, data isolation and access rules, plus degraded-behaviour tests for adapters; Principle VII requires accessibility checks. Within each story, write the tests first and see them fail before implementing.

**Organization**: Tasks are grouped by user story so each story can be implemented and tested independently. Phases follow priority: P1 stories (US1, US2, US3, US5, US6) first, then P2 (US4).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to (US1 to US6)
- All paths are relative to the repository root. The app lives in `pharmafind-app/` (abbreviated `app/` below in prose only; paths are written in full).
- "cite" means the task implements the constraints of those fields as defined in `specs/001-pharmacy-account-verification/data-model.md`; do not restate them, follow that file. "Task-specific" notes add to it.

## Path Conventions

Single Next.js project at `pharmafind-app/` with layer folders under `pharmafind-app/src/` (L1 `presentation` and `app` pages, L2 `app/api` and `interface`, L3 `logic`, L4 `data`, plus `shared` and `composition`) and tests under `pharmafind-app/tests/`, exactly as in plan.md.

## Layer and Adapter Map (constitution: Development Workflow)

Every path below `pharmafind-app/` belongs to one baseline layer, set by its folder:

| Path prefix | Layer |
|---|---|
| `src/presentation`, `src/app/**/page.tsx`, `src/app/layout.tsx` | L1 Presentation |
| `src/app/api/**/route.ts`, `src/interface` | L2 Interface Management and Security |
| `src/logic` | L3 App Logic |
| `src/data/db`, `src/data/storage`, `src/data/adapters` | L4 Data and System Services |
| `src/shared`, `src/composition` | Cross-cutting and wiring (no layer; `composition` is imported only by route handlers and cron routes) |

Adapters used by this feature, each with a mock and a defined degraded behaviour (research R-06, `contracts/adapter-ports.md`):

| Adapter (L4) | Mock | Degraded behaviour |
|---|---|---|
| Email | In-memory outbox shown at `/demo/mailbox`, fault modes | Notification stays pending and is retried about every 5 minutes; security-code mail only while its code is valid; the user is told at once (FR-028, FR-020a) |
| License Check | Seeded registry, fault modes | Result "unavailable"; the administrator can still decide, with an override reason (FR-016, FR-017b) |
| Geocoding | Seeded address table, fault modes | Pharmacy saved as pending with location "not yet confirmed" and retried; approval blocked until confirmed (FR-011a, FR-017) |

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Create the deployable project and its tooling.

- [X] T001 Create `pharmafind-app/package.json` (Next.js 16.x, React 19, TypeScript 5.x, zod, jose, Tailwind CSS, Vitest, Playwright, `@axe-core/playwright`, dependency-cruiser; exact versions pinned; `engines.node` 24; scripts `dev`, `build`, `start`, `lint`, `typecheck`, `test`, `test:e2e`) and `pharmafind-app/.nvmrc`, then run install to create the lockfile
- [X] T002 [P] Create `pharmafind-app/tsconfig.json` with `strict`, `noUncheckedIndexedAccess` and the `@/` alias to `src/`
- [X] T003 [P] Create `pharmafind-app/next.config.ts` with security headers (X-Content-Type-Options, Referrer-Policy, frame protection, a restrictive Content-Security-Policy), `poweredByHeader` off, and `Cache-Control: no-cache` for `/sw.js`
- [X] T004 [P] Set up Tailwind in `pharmafind-app/postcss.config.mjs` and `pharmafind-app/src/app/globals.css` with design tokens that meet WCAG 2.2 AA contrast, a visible focus ring, and minimum target sizes
- [X] T005 [P] Create `pharmafind-app/eslint.config.mjs` (Next config plus `jsx-a11y` rules)
- [X] T006 [P] Create `pharmafind-app/vitest.config.ts` (projects for unit, integration, contract and architecture tests, `@/` alias)
- [X] T007 [P] Create `pharmafind-app/playwright.config.ts` (web server with `DEMO_MODE=true`, `ADAPTER_MODE=mock`, a fixed demo clock; mobile and desktop projects)
- [X] T008 [P] Create `pharmafind-app/.dependency-cruiser.cjs` with the layer rules from research R-01 (L1 imports only `presentation` and `shared`; `interface` imports `logic` and, for accounts and security codes only, `data/db` ports; `logic` imports `data` ports and `shared`; `data` imports only `shared`; `composition` only from route handlers and cron routes)
- [X] T009 [P] Create `pharmafind-app/.env.example` documenting `SESSION_SECRET`, `CODE_PEPPER`, `CRON_SECRET`, `DEMO_MODE`, `ADAPTER_MODE` and the demo-only seed passwords (placeholders, never real credentials)
- [X] T010 [P] Create `pharmafind-app/vercel.json` pinning one region and declaring cron schedules for `purge-unconfirmed-accounts`, `retry-geocoding` and `retry-emails` (research R-11)
- [X] T011 [P] Create `pharmafind-app/.gitignore` and a short `pharmafind-app/README.md` pointing to `specs/001-pharmacy-account-verification/quickstart.md`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Layers, mocks, access control, shared UI shell and test helpers that every story needs.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Shared

- [X] T012 [P] Implement `pharmafind-app/src/shared/config.ts`: typed environment config with the research values as defaults (code lifetime 15 minutes, 5 code attempts, 5 login failures and 15-minute lock, 24-hour unconfirmed-account lifetime, 4 MB document limit, 15-minute geocoding retry, 5-minute email retry, 3-second adapter timeout), failing fast on missing secrets outside tests
- [X] T013 [P] Implement `pharmafind-app/src/shared/clock.ts`: `Clock` port, system clock, and a demo clock with an advance offset
- [X] T014 [P] Implement `pharmafind-app/src/shared/ids.ts`: random opaque ID generator port and implementation
- [X] T015 [P] Implement `pharmafind-app/src/shared/result.ts` (`AdapterResult` with `ok`, `no_match`, `unavailable`) and `pharmafind-app/src/shared/errors.ts` (typed application errors: validation, unauthenticated, forbidden, not found, conflict, rate limited)
- [X] T016 [P] Implement `pharmafind-app/src/shared/logger.ts`: structured logger with redaction of passwords, codes, tokens, email bodies and file contents, account IDs logged as short hashes (research R-15)
- [X] T017 [P] Implement `pharmafind-app/src/shared/timeout.ts`: `withTimeout` turning a timeout or thrown error into `{kind:'unavailable'}` and logging adapter name, operation, failure type and duration only
- [X] T018 [P] Implement `pharmafind-app/src/shared/schemas/credentials.ts`: zod schemas for email (data-model.md Account.email) and password (data-model.md "Account — Password rule": 8 to 128 characters, at least one uppercase letter, one number and one special character), shared by sign-up and password reset
- [X] T019 [P] Implement `pharmafind-app/src/shared/schemas/pharmacy.ts`: zod schemas for registration, profile edit and decision payloads (data-model.md Pharmacy.name, Pharmacy.phone, Pharmacy.contactEmail, Pharmacy.address, Pharmacy.licenseNumber, Pharmacy.accessibilityClaimed, VerificationRequest.reason, VerificationRequest.overrideReason; reason lengths 3 to 1000 as in contracts/openapi.yaml)

### Data layer (L4): database mock, storage, adapters

- [X] T020 Define `pharmafind-app/src/data/db/entities.ts`: TypeScript types for every entity in data-model.md, citing data-model.md Account.email, Account.passwordHash, Account.role, Account.confirmedAt, Account.expiresAt, Account.sessionVersion, Account.failedLoginCount, Account.lockedUntil, Account.pharmacyId, SecurityCode.purpose, SecurityCode.codeHash, SecurityCode.expiresAt, SecurityCode.usedAt, SecurityCode.invalidatedAt, SecurityCode.failedAttempts, Pharmacy.ownerAccountId, Pharmacy.name, Pharmacy.phone, Pharmacy.contactEmail, Pharmacy.address, Pharmacy.licenseNumber, Pharmacy.location, Pharmacy.locationStatus, Pharmacy.locationRetryAt, Pharmacy.accessibilityClaimed, Pharmacy.accessibilityReviewed, Pharmacy.accessibilityPendingReview, Pharmacy.verificationStatus, Pharmacy.latestRejectionReason, Pharmacy.verifiedAt, Pharmacy.version, VerificationRequest.kind, VerificationRequest.status, VerificationRequest.submission, VerificationRequest.currentReviewedAccessibility, VerificationRequest.requestedAccessibility, VerificationRequest.documentId, VerificationRequest.registryResult, VerificationRequest.decidedBy, VerificationRequest.decidedAt, VerificationRequest.reason, VerificationRequest.overrideReason, VerificationRequest.revokedBy, VerificationRequest.revokedAt, VerificationRequest.revokeReason, VerificationRequest.version, LicenseDocument.fileName, LicenseDocument.mimeType, LicenseDocument.sizeBytes, LicenseDocument.storagePath, LicenseDocument.sha256, Notification.type, Notification.status, Notification.retryCount, Notification.nextAttemptAt, Notification.relatedRequestId, Notification.relatedCodeId, ScheduledJob.type, ScheduledJob.status, and the AuditEntry fields; also the plain fields data-model.md Account.createdAt, data-model.md SecurityCode.accountId, data-model.md Pharmacy.createdAt, data-model.md Pharmacy.updatedAt, data-model.md VerificationRequest.submittedAt, data-model.md LicenseDocument.requestId, data-model.md LicenseDocument.pharmacyId, data-model.md LicenseDocument.uploadedAt, data-model.md Notification.recipientAccountId, data-model.md Notification.createdAt, data-model.md Notification.sentAt
- [X] T021 Define `pharmafind-app/src/data/db/ports.ts` (depends on T020): `AccountRepository`, `SecurityCodeRepository`, `PharmacyScopedAccess` (methods take a `PharmacyScope` and no pharmacy IDs), `UnscopedAccess` (requires an explicit actor and writes an audit entry), `NotificationOutbox`, `JobTable`, `AuditLog`, and the atomic `decide(requestId, expectedVersion, outcome)` that returns `conflict` when already decided (research R-05, R-12; contracts/adapter-ports.md)
- [X] T022 Implement `pharmafind-app/src/data/db/memory/store.ts`: process-wide in-memory tables on a `globalThis` singleton with unique-key checks and a synchronous critical-section helper (research R-02)
- [X] T023 [P] Implement `pharmafind-app/src/data/db/memory/account-repository.ts` (depends on T022): unique case-insensitive email (data-model.md Account.email), one pharmacy per account (data-model.md Account.pharmacyId), expiry (data-model.md Account.expiresAt), confirmation (data-model.md Account.confirmedAt), session version (data-model.md Account.sessionVersion), lockout counters (data-model.md Account.failedLoginCount, data-model.md Account.lockedUntil), role (data-model.md Account.role)
- [X] T024 [P] Implement `pharmafind-app/src/data/db/memory/security-code-repository.ts` (depends on T022): store only the hash (data-model.md SecurityCode.codeHash), purpose (data-model.md SecurityCode.purpose), expiry (data-model.md SecurityCode.expiresAt), single use (data-model.md SecurityCode.usedAt), invalidation of older codes (data-model.md SecurityCode.invalidatedAt), burn after failed guesses (data-model.md SecurityCode.failedAttempts)
- [X] T025 [P] Implement `pharmafind-app/src/data/db/memory/pharmacy-scoped-access.ts` (depends on T022): pharmacy, verification request, license document metadata and notification access that only ever uses the scope's pharmacy (data-model.md Pharmacy.ownerAccountId, data-model.md Pharmacy.version, data-model.md VerificationRequest.pharmacyId); never exports the raw tables
- [X] T026 [P] Implement `pharmafind-app/src/data/db/memory/unscoped-access.ts` (depends on T022): admin and system access with a mandatory actor and an audit entry per call, plus the atomic decision operation updating the request and pharmacy together (data-model.md VerificationRequest.version, data-model.md VerificationRequest.status, data-model.md VerificationRequest.decidedBy, data-model.md VerificationRequest.decidedAt, data-model.md Pharmacy.version)
- [X] T027 [P] Implement `pharmafind-app/src/data/db/memory/notification-outbox.ts`, `job-table.ts` and `audit-log.ts` (depends on T022): outbox status, retry and code-link fields (data-model.md Notification.status, data-model.md Notification.retryCount, data-model.md Notification.nextAttemptAt, data-model.md Notification.relatedCodeId), job table (data-model.md ScheduledJob.type, data-model.md ScheduledJob.status), audit entries (data-model.md AuditEntry fields)
- [X] T028 [P] Implement `pharmafind-app/src/data/storage/port.ts` and `pharmafind-app/src/data/storage/memory-storage.ts`: `FileStorage` store, retrieve, remove with opaque generated paths (data-model.md LicenseDocument.storagePath) and a total size cap
- [X] T029 [P] Implement `pharmafind-app/src/data/adapters/fault-injection.ts`: per-adapter fault mode (`none`, `unavailable`, `slow`) settable from config and from the demo control
- [X] T030 [P] Implement the Email adapter: `pharmafind-app/src/data/adapters/email/port.ts` and `mock.ts` (in-memory outbox readable by the demo mailbox, fault modes) per contracts/adapter-ports.md
- [X] T031 [P] Implement the License Check adapter: `pharmafind-app/src/data/adapters/license-check/port.ts` and `mock.ts` (seeded registry: known number returns `ok`, other returns `no_match`, fault mode returns `unavailable`) per contracts/adapter-ports.md
- [X] T032 [P] Implement the Geocoding adapter: `pharmafind-app/src/data/adapters/geocoding/port.ts` and `mock.ts` (seeded address table for one fictional city, trimmed case-insensitive comparison only, no normalization layer; unknown address returns `no_match`) per contracts/adapter-ports.md

### Interface layer (L2) and composition

- [X] T033 [P] Implement `pharmafind-app/src/interface/http/errors.ts` and `responses.ts`: standard error body, status mapping from shared errors, `X-Request-Id`, identical 404 body for nonexistent and other-pharmacy resources
- [X] T034 [P] Implement `pharmafind-app/src/interface/http/validate.ts`: parse JSON and multipart bodies with zod and return 422 with per-field messages
- [X] T035 [P] Implement `pharmafind-app/src/interface/http/origin-check.ts`: same-origin and content-type check for mutating requests (research R-03)
- [X] T036 [P] Implement `pharmafind-app/src/interface/http/rate-limiter.ts`: in-memory sliding-window `RateLimiter` keyed by email and IP with configurable windows
- [X] T037 [P] Implement `pharmafind-app/src/interface/access/password.ts`: scrypt hashing and constant-time verification with parameters stored in the hash (data-model.md Account.passwordHash)
- [X] T038 [P] Implement `pharmafind-app/src/interface/access/session.ts`: signed `jose` session cookie (`HttpOnly`, `Secure`, `SameSite=Lax`, 2 hours) carrying only account ID, role and session version (data-model.md Account.sessionVersion, data-model.md Account.role)
- [X] T039 Implement `pharmafind-app/src/interface/access/guards.ts` (depends on T023, T038): `requireSession`, `requireRole`, and the only constructor of `PharmacyScope`, derived from the account's linked pharmacy and never from the request (data-model.md Account.pharmacyId, data-model.md Account.role); returns 401 when not logged in and 403 for the wrong role
- [X] T040 [P] Implement `pharmafind-app/src/logic/notifications/notification-service.ts` (depends on T027, T030): compose and send `security_code` mail through the Email adapter, queue it for retry when sending fails (linking it to its code), surface the failure to the caller at once, and clear the body once the email is sent (data-model.md Notification.type, data-model.md Notification.status, data-model.md Notification.relatedRequestId, data-model.md Notification.relatedCodeId, data-model.md Notification.subject, data-model.md Notification.body; task-specific: a security code appears only in `security_code` mail and no mail ever contains a password)
- [X] T041 Implement `pharmafind-app/src/data/db/seed.ts` (depends on T023, T025, T031, T032): deterministic demo seed taking an injected password hasher (the data layer must not import `interface`): one administrator; staff with no pharmacy; staff with a pending pharmacy; staff with a verified pharmacy holding a reviewed accessibility value; staff with a rejected pharmacy and reason; registry numbers and addresses matching the mocks (data-model.md Seed data section)
- [X] T042 Implement `pharmafind-app/src/composition/container.ts` (depends on T012 to T041): wires ports to implementations by `ADAPTER_MODE`, holds the `globalThis` singleton, runs the seed with the scrypt hasher, and exposes `reset()` (research R-02, R-06)

### Presentation shell (L1)

- [X] T043 [P] Implement `pharmafind-app/src/presentation/api-client.ts`: typed `fetch` wrapper for `/api/*` (JSON and multipart) that maps the standard error body; the only way pages reach the backend
- [X] T044 [P] Implement accessible base components in `pharmafind-app/src/presentation/components/` (`FormField` with bound label and error text, `ErrorSummary` that receives focus and is announced, `StatusText` that always spells the status in words, `PageShell` with skip link and landmarks, `Disclaimer` with the persistent pharmacist notice)
- [X] T045 Create `pharmafind-app/src/app/layout.tsx`, `manifest.ts`, `offline/page.tsx`, `pharmafind-app/public/sw.js`, `public/offline.html`, `public/icons/` and a client component that registers the worker; the worker caches only the static app shell and the offline page and never `/api/*` or pages showing account or pharmacy data (research R-10)

### Foundation tests

- [X] T046 [P] Create `pharmafind-app/tests/architecture/layers.test.ts`: runs dependency-cruiser with `.dependency-cruiser.cjs` and fails on any layer violation
- [X] T047 [P] Create test helpers `pharmafind-app/tests/helpers/test-container.ts` (fixed clock, small limits, mock adapters), `request-builder.ts` (build `Request` objects for route handlers, with session cookies), `fixtures.ts`, and `pharmafind-app/tests/a11y/axe.ts`
- [X] T048 [P] Unit tests for credentials schemas, including password boundaries at 7, 8 and 128 characters and each missing character class, in `pharmafind-app/tests/unit/shared/schemas.test.ts`
- [X] T049 [P] Unit tests for password hashing, session tokens (tamper, expiry, old session version) and the rate limiter in `pharmafind-app/tests/unit/interface/access-primitives.test.ts`
- [X] T050 [P] Unit tests for logger redaction, `withTimeout` and the demo clock in `pharmafind-app/tests/unit/shared/utilities.test.ts`
- [X] T051 [P] Unit tests for the three adapter mocks including every fault mode in `pharmafind-app/tests/unit/data/adapters.test.ts`
- [X] T052 Integration tests for the data layer in `pharmafind-app/tests/integration/data-layer.test.ts` (depends on T025, T026): scoped access cannot read or change another pharmacy, unscoped access requires an actor and writes an audit entry, two concurrent `decide` calls yield exactly one winner

**Checkpoint**: Foundation ready; user story work can begin.

---

## Phase 3: User Story 1 - Pharmacy staff create an account and sign in (Priority: P1) 🎯 MVP

**Goal**: Staff can sign up, confirm their email with an emailed code, log in, log out and reset a forgotten password; unconfirmed accounts expire.

**Independent Test**: Create an account, confirm with the code from the demo mailbox, log out, log in, reset the password with a new code, and log in with the new password (spec User Story 1; quickstart scenario 1).

### Tests for User Story 1 ⚠️ write first, expect failure

- [X] T053 [P] [US1] Contract tests for all `/api/auth/*` routes in `pharmafind-app/tests/contract/auth.contract.test.ts`: validation cases (missing, malformed, password rule boundaries), 409 on a confirmed email, one generic 401 for wrong password, unknown email and unconfirmed account, lockout after five failures, rate-limit 429, 202 for reset requests of any email, logout, session role
- [X] T054 [P] [US1] Integration tests for account flows in `pharmafind-app/tests/integration/account-flows.test.ts` using the controllable clock: code expires at 15 minutes, single use, five wrong guesses burn it, a new code invalidates older ones, unconfirmed account replaced by a new sign-up, deleted by the purge job after 24 hours, password reset increments the session version and old sessions fail
- [X] T055 [P] [US1] Degraded-behaviour test in `pharmafind-app/tests/integration/auth-email-degraded.test.ts`: email adapter unavailable on sign-up and resend returns the 502 error, the account state is not corrupted, and a later request succeeds (FR-028); also that a failed code email is stored as a pending `security_code` notification linked to its code (delivery by the retry job is tested in T081)
- [X] T056 [P] [US1] End-to-end test in `pharmafind-app/tests/e2e/us1-account.spec.ts` for sign-up, confirmation, login, logout and reset using only the keyboard, with axe-core checks on every screen and state

### Implementation for User Story 1

- [X] T057 [US1] Implement `pharmafind-app/src/interface/access/security-codes.ts` (depends on T024, T040): generate six-digit codes, store only the keyed hash, verify, invalidate older codes, burn after failed guesses (data-model.md SecurityCode.codeHash, data-model.md SecurityCode.expiresAt, data-model.md SecurityCode.usedAt, data-model.md SecurityCode.invalidatedAt, data-model.md SecurityCode.failedAttempts, data-model.md SecurityCode.purpose)
- [X] T058 [US1] Implement `pharmafind-app/src/interface/access/account-service.ts` (depends on T037, T057): sign-up (replacing an unconfirmed account with the same email), confirm email, resend, login with lockout, reset request and confirm incrementing the session version (data-model.md Account.email, data-model.md Account.passwordHash, data-model.md Account.confirmedAt, data-model.md Account.expiresAt, data-model.md Account.sessionVersion, data-model.md Account.failedLoginCount, data-model.md Account.lockedUntil; task-specific: reset requests always answer the same way)
- [X] T059 [P] [US1] Implement route handlers `pharmafind-app/src/app/api/auth/signup/route.ts`, `confirm-email/route.ts` and `resend-code/route.ts` (depends on T058; Node runtime, origin check, rate limiting, uniform responses)
- [X] T060 [P] [US1] Implement route handlers `pharmafind-app/src/app/api/auth/login/route.ts`, `logout/route.ts` and `session/route.ts` (depends on T058)
- [X] T061 [P] [US1] Implement route handlers `pharmafind-app/src/app/api/auth/password-reset/request/route.ts` and `confirm/route.ts` (depends on T058)
- [X] T062 [US1] Implement `pharmafind-app/src/logic/scheduler/runner.ts` (depends on T027): job registry that runs a job by name or all due jobs against the `Clock`, recording last and next run in the job table (data-model.md ScheduledJob.type, data-model.md ScheduledJob.status)
- [X] T063 [US1] Implement `pharmafind-app/src/logic/scheduler/jobs/purge-unconfirmed-accounts.ts` (depends on T062, T023): delete unconfirmed accounts past their expiry (data-model.md Account.expiresAt, data-model.md Account.confirmedAt) and register it in the runner
- [X] T064 [P] [US1] Implement `pharmafind-app/src/interface/http/demo-guard.ts` and `pharmafind-app/src/app/api/cron/[job]/route.ts` (depends on T062): cron bearer-secret check, 404 for unknown jobs, 401 without the secret
- [X] T065 [P] [US1] Implement demo routes `pharmafind-app/src/app/api/demo/mailbox/route.ts`, `clock/route.ts`, `faults/route.ts`, `jobs/run/route.ts` and `reset/route.ts` (depends on T064; each returns 404 unless `DEMO_MODE=true`)
- [X] T066 [P] [US1] Create pages `pharmafind-app/src/app/portal/signup/page.tsx` and `portal/confirm-email/page.tsx` (code field allows paste and autofill with `autocomplete="one-time-code"`; errors name the field in text; use `ErrorSummary`)
- [X] T067 [P] [US1] Create pages `pharmafind-app/src/app/portal/login/page.tsx`, `portal/forgot-password/page.tsx` and `portal/reset-password/page.tsx`
- [X] T068 [P] [US1] Create `pharmafind-app/src/app/page.tsx` (home with links for staff, admin and the public list) and demo pages `pharmafind-app/src/app/demo/page.tsx` (clock, fault modes, run jobs, reset) and `demo/mailbox/page.tsx`

**Checkpoint**: User Story 1 is fully functional and testable on its own.

---

## Phase 4: User Story 2 - Staff register a pharmacy and submit a license (Priority: P1)

**Goal**: A logged-in staff member registers one pharmacy with details, address, accessibility answer and a license document; it is saved as pending, even if the address service is down.

**Independent Test**: Log in as staff with no pharmacy, register with a valid license document, and see "pending, listing not live yet" while the public list does not show it (spec User Story 2; quickstart scenario 2).

### Tests for User Story 2 ⚠️ write first, expect failure

- [X] T069 [P] [US2] Contract tests for `GET` and `POST /api/pharmacy` in `pharmafind-app/tests/contract/pharmacy-register.contract.test.ts`: missing and malformed fields, unknown address (422, nothing saved), unsupported type, renamed executable, oversize (just over 4 MB) and exactly 4 MB documents, accessibility restricted to yes, no or unknown with `unknown` default, second pharmacy 409, anonymous 401, administrator 403
- [X] T070 [P] [US2] Integration tests for registration in `pharmafind-app/tests/integration/registration.test.ts`: saved as pending with a registration request and stored document, address `no_match` refuses, address `unavailable` saves as not yet confirmed, a failure part-way leaves no pharmacy, request or stored file (FR-013), the accessibility claim is not exposed as reviewed
- [X] T071 [P] [US2] Integration tests for the geocoding retry job in `pharmafind-app/tests/integration/geocoding-retry.test.ts`: a pharmacy not yet confirmed becomes confirmed when the adapter recovers, stays pending with a "correct your address" state on `no_match` (FR-011b); the in-place address correction itself is tested in T102 and T103
- [X] T072 [P] [US2] End-to-end test in `pharmafind-app/tests/e2e/us2-register.spec.ts`: keyboard-only registration, "address still being confirmed" state, axe-core on each state

### Implementation for User Story 2

- [X] T073 [US2] Implement `pharmafind-app/src/logic/pharmacy/document-service.ts` (depends on T028): verify file signature (PDF, JPEG, PNG) and size, store through `FileStorage`, keep sanitized metadata and a SHA-256 (data-model.md LicenseDocument.fileName, data-model.md LicenseDocument.mimeType, data-model.md LicenseDocument.sizeBytes, data-model.md LicenseDocument.storagePath, data-model.md LicenseDocument.sha256)
- [X] T074 [US2] Implement `pharmafind-app/src/logic/pharmacy/registration-service.ts` (depends on T073, T025, T032): validate, geocode through the adapter with `withTimeout`, create the pharmacy, a `registration` request and the document as one unit with rollback, link the pharmacy to the account (data-model.md Pharmacy.ownerAccountId, data-model.md Pharmacy.name, data-model.md Pharmacy.phone, data-model.md Pharmacy.contactEmail, data-model.md Pharmacy.address, data-model.md Pharmacy.licenseNumber, data-model.md Pharmacy.location, data-model.md Pharmacy.locationStatus, data-model.md Pharmacy.locationRetryAt, data-model.md Pharmacy.accessibilityClaimed, data-model.md Pharmacy.verificationStatus, data-model.md VerificationRequest.kind, data-model.md VerificationRequest.status, data-model.md VerificationRequest.submission, data-model.md VerificationRequest.documentId, data-model.md Account.pharmacyId; task-specific: `unavailable` saves the pharmacy as not yet confirmed and schedules the retry, `no_match` refuses)
- [X] T075 [US2] Implement `pharmafind-app/src/logic/pharmacy/own-view.ts`: map a pharmacy to the `OwnPharmacy` response with `liveToConsumers`, `accessibilityChangeUnderReview` and status in words (data-model.md Pharmacy.verificationStatus, data-model.md Pharmacy.latestRejectionReason, data-model.md Pharmacy.locationStatus, data-model.md Pharmacy.accessibilityReviewed, data-model.md Pharmacy.accessibilityPendingReview)
- [X] T076 [US2] Implement `pharmafind-app/src/app/api/pharmacy/route.ts` `GET` and `POST` (depends on T074, T075, T039): staff only, no pharmacy ID in the path or body, multipart parsing, contract per `contracts/openapi.yaml`
- [X] T077 [US2] Implement `pharmafind-app/src/logic/scheduler/jobs/retry-geocoding.ts` (depends on T062, T032): retry pharmacies that are not yet confirmed, mark `no_match` results, and register in the runner (data-model.md Pharmacy.locationStatus, data-model.md Pharmacy.locationRetryAt, data-model.md Pharmacy.location)
- [X] T078 [P] [US2] Create pages `pharmafind-app/src/app/portal/pharmacy/page.tsx` (status in words, "listing hidden until verified", "address still being confirmed", and "address not found, please correct it" when the location has no match) and `portal/pharmacy/register/page.tsx` (registration form with document upload, accessibility choice defaulting to unknown)

**Checkpoint**: User Stories 1 and 2 both work independently.

---

## Phase 5: User Story 3 - Administrator reviews and approves or rejects (Priority: P1)

**Goal**: A pre-created administrator opens a request, sees details, accessibility answer, registry result and document, then approves (with override reason when required) or rejects (with a reason), and can revoke a verified pharmacy; rejection and revocation emails go out and are retried.

**Independent Test**: With a pending pharmacy and the seeded admin, open the request, approve it and see the pharmacy become verified; reject another with a reason; revoke a verified one (spec User Story 3; quickstart scenario 3).

### Tests for User Story 3 ⚠️ write first, expect failure

- [X] T079 [P] [US3] Contract tests for `/api/admin/*` in `pharmafind-app/tests/contract/admin.contract.test.ts`: anonymous 401, staff 403, list filters, details with registry result `found`, `not_found` and `unavailable`, missing reason 422, override reason required only when the registry did not find the license, location not yet confirmed blocks approval (409) while rejecting works, second decision 409, revoke only for verified, revoke needs a reason
- [X] T080 [P] [US3] Integration tests for the verification service in `pharmafind-app/tests/integration/verification.test.ts`: approve and reject transitions, approval sets the reviewed accessibility value to the claimed one, revocation sets rejected and records the revoker, audit entries written, `Promise.all` of two decisions yields exactly one winner (FR-029), registry `unavailable` still lets the administrator decide with an override reason
- [X] T081 [P] [US3] Integration tests in `pharmafind-app/tests/integration/rejection-emails.test.ts`: rejection and revocation emails are queued and sent, none on approval, with the email adapter unavailable the notification stays pending and is delivered once by the retry job after recovery, and the portal status and reason are correct meanwhile (FR-020a); also that a pending `security_code` notification is delivered by the retry job while its code is valid, is skipped and its body cleared once the code has expired or been replaced, and has its body cleared after it is sent (FR-028)
- [X] T082 [P] [US3] End-to-end test in `pharmafind-app/tests/e2e/us3-admin.spec.ts`: keyboard-only administrator login, review, override reason, approve, reject and revoke; axe-core on the list, detail and each state

### Implementation for User Story 3

- [X] T083 [US3] Implement `pharmafind-app/src/logic/pharmacy/verification-service.ts` (depends on T026, T031): list requests, open a request (calls the License Check adapter with `withTimeout` and stores the result), decide with override and reason rules, block approval while the location is not confirmed, revoke a verified pharmacy, write audit entries (data-model.md VerificationRequest.registryResult, data-model.md VerificationRequest.status, data-model.md VerificationRequest.decidedBy, data-model.md VerificationRequest.decidedAt, data-model.md VerificationRequest.reason, data-model.md VerificationRequest.overrideReason, data-model.md VerificationRequest.revokedBy, data-model.md VerificationRequest.revokedAt, data-model.md VerificationRequest.revokeReason, data-model.md VerificationRequest.version, data-model.md Pharmacy.verificationStatus, data-model.md Pharmacy.latestRejectionReason, data-model.md Pharmacy.verifiedAt, data-model.md Pharmacy.accessibilityReviewed, data-model.md Pharmacy.version)
- [X] T084 [US3] Extend `pharmafind-app/src/logic/notifications/notification-service.ts` (same file as T040, so after it) with rejection, revocation and accessibility-rejection composers that queue and send once, leaving failures pending for retry (data-model.md Notification.type, data-model.md Notification.status, data-model.md Notification.retryCount, data-model.md Notification.nextAttemptAt)
- [X] T085 [US3] Implement `pharmafind-app/src/logic/scheduler/jobs/retry-emails.ts` (depends on T062, T084): resend pending notifications about every 5 minutes, including the `security_code` notifications queued by T040 (sent only while their linked code is valid; otherwise skipped and their body cleared) and register in the runner (data-model.md Notification.status, data-model.md Notification.nextAttemptAt, data-model.md Notification.relatedCodeId, data-model.md Notification.body)
- [X] T086 [P] [US3] Implement `pharmafind-app/src/app/api/admin/requests/route.ts` and `pharmafind-app/src/app/api/admin/requests/[requestId]/route.ts` (depends on T083; administrator only; opening a request never fails when the registry is down)
- [X] T087 [P] [US3] Implement `pharmafind-app/src/app/api/admin/requests/[requestId]/document/route.ts`, `[requestId]/decision/route.ts` and `pharmafind-app/src/app/api/admin/pharmacies/[pharmacyId]/revoke/route.ts` (depends on T083; documents served as attachments with `nosniff`)
- [X] T088 [P] [US3] Create pages `pharmafind-app/src/app/admin/login/page.tsx` and `admin/requests/page.tsx` (pending first, kind and status stated in words)
- [X] T089 [US3] Create `pharmafind-app/src/app/admin/requests/[requestId]/page.tsx` (depends on T086, T087): details, accessibility answer, location status, registry result in words ("found", "not found", "unavailable"), document download, decision form with reason and override reason fields, revoke control

**Checkpoint**: User Stories 1 to 3 work independently; the verification loop is complete.

---

## Phase 6: User Story 5 - Only verified pharmacies are visible to consumers (Priority: P1)

**Goal**: A public endpoint and an interim page list only verified pharmacies with the verified badge and the administrator-reviewed accessibility value.

**Independent Test**: With a pending, a rejected and a verified pharmacy, load the public list without logging in and see only the verified one with its badge (spec User Story 5; quickstart scenario 5).

### Tests for User Story 5 ⚠️ write first, expect failure

- [X] T090 [P] [US5] Contract tests for `GET /api/public/pharmacies` in `pharmafind-app/tests/contract/public.contract.test.ts`: only verified pharmacies, `verified` flag present, only the reviewed accessibility value (null means no information, a pending claim never appears), no private fields (licence number, owner, documents), `Cache-Control` of at most 30 seconds, works without a session
- [X] T091 [P] [US5] Integration tests in `pharmafind-app/tests/integration/visibility.test.ts`: pending and rejected never appear, approval makes a pharmacy appear and revocation removes it at once, an accessibility claim under review does not leak
- [X] T092 [P] [US5] End-to-end test in `pharmafind-app/tests/e2e/us5-public.spec.ts`: anonymous visit of the interim list shows the badge and the persistent disclaimer; axe-core check

### Implementation for User Story 5

- [X] T093 [US5] Implement `pharmafind-app/src/logic/pharmacy/visibility.ts` (depends on T025): the public view of verified pharmacies exposing only name, address, phone, verified flag and the reviewed accessibility value (data-model.md Pharmacy.verificationStatus, data-model.md Pharmacy.accessibilityReviewed)
- [X] T094 [US5] Implement `pharmafind-app/src/app/api/public/pharmacies/route.ts` (depends on T093): no login required, `Cache-Control: public, s-maxage=30`
- [X] T095 [US5] Create the interim page `pharmafind-app/src/app/(consumer)/pharmacies/page.tsx` (depends on T094): list with a text "Verified pharmacy" badge and accessibility information in words, including the persistent `Disclaimer`; add a code comment that feature 003 must remove this page when it builds search

**Checkpoint**: User Stories 1, 2, 3 and 5 work independently.

---

## Phase 7: User Story 6 - Staff can access only their own pharmacy (Priority: P1)

**Goal**: Every staff route is limited to the caller's own pharmacy, every role violation is denied, and cross-pharmacy attempts reveal nothing.

**Independent Test**: With two staff accounts and two pharmacies, attempt to view, edit, resubmit or download documents of the other pharmacy and call administrator routes; every attempt is denied and nothing changes (spec User Story 6; quickstart scenario 6).

### Tests for User Story 6 ⚠️ write first, expect failure

- [X] T096 [P] [US6] Contract tests in `pharmafind-app/tests/contract/isolation.contract.test.ts`, parametrized over every route in `contracts/openapi.yaml`: anonymous gets 401 on all staff and admin routes, staff get 403 on all admin routes, staff A gets identical 404 bodies for other-pharmacy and nonexistent document IDs, a pharmacy ID supplied in the body or query is ignored, data of pharmacy B is unchanged afterwards
- [X] T097 [P] [US6] Integration tests in `pharmafind-app/tests/integration/isolation.test.ts`: no scoped accessor accepts a pharmacy ID, unscoped access without an actor fails, administrator and job accesses are audited, license documents are reachable only by the owner and administrators
- [X] T098 [US6] Extend `pharmafind-app/tests/architecture/layers.test.ts` (same file as T046, so after it) to fail when any file outside `src/data/db` and `src/composition` imports a raw repository or table, or constructs a `PharmacyScope` outside `src/interface/access/guards.ts`
- [X] T099 [P] [US6] Create `pharmafind-app/tests/architecture/route-guards.test.ts`: scan `src/app/api/**/route.ts` and fail if a staff or admin route does not call `requireSession` or `requireRole`
- [X] T100 [P] [US6] End-to-end test in `pharmafind-app/tests/e2e/us6-isolation.spec.ts`: two staff sessions, URL guessing for status and documents, and the not-found page revealing nothing about the other pharmacy; axe-core check

### Implementation for User Story 6

- [X] T101 [US6] Implement `pharmafind-app/src/app/api/pharmacy/documents/[documentId]/route.ts` (depends on T073, T039): owner-scoped download as an attachment with `nosniff`, identical 404 for any document that is not the caller's

**Checkpoint**: All P1 stories work independently and the isolation rules are enforced by tests.

---

## Phase 8: User Story 4 - Staff see their status and resubmit if rejected (Priority: P2)

**Goal**: Staff see pending, verified or rejected with the reason; rejected pharmacies can resubmit; verified pharmacies can edit contact details (back to pending after a warning) or change only accessibility (stays verified, reviewed by an administrator).

**Independent Test**: Reject a pharmacy with a reason, see the reason as staff, resubmit with a new document and see it pending again; change only accessibility on a verified pharmacy and see it stay verified until approved (spec User Story 4; quickstart scenario 4).

### Tests for User Story 4 ⚠️ write first, expect failure

- [X] T102 [P] [US4] Contract tests for `PATCH /api/pharmacy` and `POST /api/pharmacy/resubmit` in `pharmafind-app/tests/contract/pharmacy-edit.contract.test.ts`: contact change without `confirmWillHide` is 409, name and licence changes are 422, an address change on a verified pharmacy is 422, an address-only change on a pending pharmacy with an unconfirmed location is accepted (any other field in that case is 422, and it is 409 when the location is already confirmed), accessibility-only change keeps the pharmacy verified, resubmission only for rejected (409 otherwise), resubmission validates like registration, anonymous 401, administrator 403
- [X] T103 [P] [US4] Integration tests in `pharmafind-app/tests/integration/profile-and-accessibility.test.ts`: contact change moves verified to pending with a `profile_change` request, accessibility-only change creates an `accessibility_change` request and the public view keeps the last reviewed value, approval publishes the new value, rejection keeps the old value and emails the reason, a newer pending answer replaces the earlier one, history of requests is kept (FR-022), and a corrected address on a pending pharmacy resets the location status, updates the open request and is located again (and is retried by the geocoding job when the adapter is unavailable) (FR-011b)
- [X] T104 [P] [US4] End-to-end test in `pharmafind-app/tests/e2e/us4-status-edit.spec.ts`: status for each state in words, warning before contact edit, "accessibility change under review" text, resubmission flow; keyboard-only; axe-core on each state

### Implementation for User Story 4

- [X] T105 [US4] Implement `pharmafind-app/src/logic/pharmacy/profile-service.ts` (depends on T025, T074): edit contact details with the warning confirmation (moves verified to pending and creates a `profile_change` request), accessibility-only change (creates an `accessibility_change` request without changing status), resubmission of a rejected pharmacy, in-place address correction while the pharmacy is pending with a location that is not yet confirmed or has no match (reset the location status, update the open request's submission, call the Geocoding adapter again and schedule the retry if it is unavailable; no other field may change then), refusal to edit name, address or licence number while verified (data-model.md Pharmacy.name, data-model.md Pharmacy.address, data-model.md Pharmacy.licenseNumber, data-model.md Pharmacy.phone, data-model.md Pharmacy.contactEmail, data-model.md Pharmacy.accessibilityClaimed, data-model.md Pharmacy.accessibilityPendingReview, data-model.md Pharmacy.verificationStatus, data-model.md VerificationRequest.kind, data-model.md VerificationRequest.currentReviewedAccessibility, data-model.md VerificationRequest.requestedAccessibility)
- [X] T106 [US4] Implement `pharmafind-app/src/logic/pharmacy/accessibility-review.ts` (depends on T105): approving copies the requested value into the reviewed value, rejecting keeps the last reviewed value and records the reason (data-model.md Pharmacy.accessibilityReviewed, data-model.md Pharmacy.accessibilityPendingReview, data-model.md VerificationRequest.reason)
- [X] T107 [US4] Integrate accessibility review into `pharmafind-app/src/logic/pharmacy/verification-service.ts` (same file as T083, so after it): route `accessibility_change` requests to the accessibility review and send the accessibility-rejection email
- [X] T108 [US4] Add the `PATCH` handler to `pharmafind-app/src/app/api/pharmacy/route.ts` (same file as T076, so after it), depending on T105; it also accepts the address-only correction for a pending pharmacy as described in `contracts/openapi.yaml`
- [X] T109 [P] [US4] Implement `pharmafind-app/src/app/api/pharmacy/resubmit/route.ts` (depends on T105)
- [X] T110 [P] [US4] Create pages `pharmafind-app/src/app/portal/pharmacy/edit/page.tsx` (warning with explicit confirmation when contact details change) and `portal/pharmacy/resubmit/page.tsx`, plus `portal/pharmacy/correct-address/page.tsx` (shown when a pending pharmacy's location is not yet confirmed or has no match; it explains the situation in text and offers only the address fields)
- [X] T111 [US4] Update `pharmafind-app/src/app/portal/pharmacy/page.tsx` (same file as T078, so after it) to show the rejection reason, "accessibility change under review" and links to edit, resubmit and, for a pending pharmacy whose location is not yet confirmed or has no match, `portal/pharmacy/correct-address/page.tsx`
- [X] T112 [US4] Update `pharmafind-app/src/app/admin/requests/[requestId]/page.tsx` (same file as T089, so after it) to show the current and requested accessibility values for `accessibility_change` requests

**Checkpoint**: All six user stories work independently.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [X] T113 [P] Create `pharmafind-app/tests/a11y/all-pages.spec.ts` (axe-core on every page and state in the app) and `pharmafind-app/tests/unit/a11y/contrast.test.ts` (design-token contrast ratios meet WCAG 2.2 AA)
- [X] T114 [P] Write `pharmafind-app/docs/accessibility-checklist.md`: manual pass with a screen reader (NVDA or VoiceOver), 200 percent zoom, reflow at 320 px, target size and focus visibility, for sign-up, registration, administrator decision and password reset (SC-010)
- [X] T115 [P] Create `pharmafind-app/tests/e2e/pwa.spec.ts`: manifest valid and installable, service worker never caches `/api/*`, offline reload shows only the offline page with no account or pharmacy data
- [X] T116 [P] Create `pharmafind-app/tests/contract/csrf.contract.test.ts`: every mutating route rejects a cross-origin request and a wrong content type
- [X] T117 [P] Create `pharmafind-app/tests/integration/log-redaction.test.ts`: run the main flows and assert that no log line contains a password, security code, token or email body (FR-009), and that no stored notification body or log line still holds a security code after the email is sent or the code is used, expired or replaced (data-model.md SecurityCode.codeHash)
- [X] T118 [P] Finish `pharmafind-app/.env.example` and `pharmafind-app/README.md` with the demo accounts, the mailbox and demo-control instructions, and the note that mock state resets on a cold start (research R-02)
- [X] T119 Make `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` pass in `pharmafind-app/` and confirm `vercel.json` and the environment variable list match the quickstart's Vercel readiness section
- [X] T120 Run every scenario in `specs/001-pharmacy-account-verification/quickstart.md` end to end and fix any gap found
- [X] T121 Review the finished app against the plan's Constitution Check table (Principles I to VIII) and record the result in `specs/001-pharmacy-account-verification/checklists/constitution-review.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies; start immediately.
- **Foundational (Phase 2)**: depends on Setup; blocks every user story.
- **User Stories (Phases 3 to 8)**: all depend on Foundational.
  - US1 first: it provides accounts, sessions, the scheduler runner, cron and demo routes that later stories reuse.
  - US2 needs US1 (login) but its tests can use seeded accounts.
  - US3 needs US2's registration for end-to-end flow but can be tested on the seeded pending pharmacy.
  - US5 needs only the seed for its tests; end-to-end it benefits from US3.
  - US6 tests every route, so run it after US2, US3 and US5 exist (and again after US4).
  - US4 depends on US2 (registration) and US3 (decisions).
- **Polish (Phase 9)**: after the stories you want to ship.

### Same-File Ordering

T040 → T084 (notification service); T046 → T098 (architecture test); T076 → T108 (pharmacy route); T078 → T111 (status page); T083 → T107 (verification service); T089 → T112 (admin detail page).

### Within Each User Story

Tests first and failing; then models and services; then routes; then pages; then run the story's end-to-end test.

### Parallel Opportunities

- Setup tasks T002 to T011 can run together after T001.
- In Foundational, T012 to T019 (shared) are parallel; T023 to T032 (repositories, storage, adapters) are parallel once T020 to T022 are done; T033 to T038 (HTTP and access primitives) are parallel; T043 and T044 are parallel; T048 to T051 are parallel.
- In every story, all test tasks marked [P] run together, and route and page tasks marked [P] run together.
- With several developers, once Foundational is done, US1 can proceed while another developer starts US5's contract tests and US3's service work.

---

## Parallel Example: User Story 1

```bash
# Tests together (they are in different files):
Task: "Contract tests for /api/auth/* in pharmafind-app/tests/contract/auth.contract.test.ts"
Task: "Account flow integration tests in pharmafind-app/tests/integration/account-flows.test.ts"
Task: "Email-degraded test in pharmafind-app/tests/integration/auth-email-degraded.test.ts"
Task: "End-to-end test in pharmafind-app/tests/e2e/us1-account.spec.ts"

# Routes together once account-service.ts exists:
Task: "signup, confirm-email, resend-code routes"
Task: "login, logout, session routes"
Task: "password-reset routes"
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. Complete Phase 1 (Setup) and Phase 2 (Foundational).
2. Complete Phase 3 (User Story 1: accounts).
3. **Stop and validate**: run its tests and quickstart scenario 1; demo sign-up, confirmation, login and reset using the demo mailbox.

### Verification Loop (the P1 core)

4. Add US2 (registration), then US3 (administrator review), then US5 (public visibility) and US6 (isolation tests). Together these deliver the product's trust guarantee: only verified pharmacies are visible, and staff reach only their own data.

### Incremental Delivery

5. Add US4 (status, resubmission, edits, accessibility review changes).
6. Finish with Polish: full accessibility pass, PWA and CSRF checks, build, and constitution review.

Each story adds value without breaking earlier ones; stop at any checkpoint to validate.

---

## Notes

- [P] tasks touch different files and have no dependency on incomplete tasks.
- Do not add any data translation or normalization layer; mocks use Pharmafind's own typed results (research R-14).
- Features 002 and 003 add their own folders under the same layers; feature 003 must remove the interim page created in T095.
- Commit after each task or logical group, and keep the architecture test green throughout.
