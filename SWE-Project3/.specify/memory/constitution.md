# Pharmafind Constitution

## Core Principles

### I. Strict Layered Architecture and Dependency Direction
Pharmafind MUST follow the documented five-layer architecture: L1 Presentation, L2 Interface
Management and Security, L3 App Logic, L4 Data and System Services, L5 External Systems.
- Dependencies MUST flow only in the documented direction: L1 → L2 (HTTPS requests/responses),
  L2 → L3 (calls), L2 → L4 (DB access for authentication and access control only),
  L3 → L4 (data access and external-system calls), L4 → L5 (external-system calls).
- Upward calls and layer skipping are forbidden. In particular: L1 MUST NOT reach L3, L4 or L5;
  L3 MUST NOT call L2 or L1; L5 systems MUST be reached only through an L4 adapter.
- Business rules (search ranking, verification gating, feed validation rules, notification
  policy) MUST live in L3. L2 handles request validation, authentication and authorization
  only. L1 holds no business rules.
- All pharmacy stock/price data, whether from a portal CSV upload or an automatic POS feed, MUST
  enter through the single Feed Import component.
- Each component MUST be placed in the layer the architecture documents assign it. Moving a
  component or adding a dependency edge requires a documented amendment to the architecture
  baseline in the same change.

Rationale: The layering is the system's main structural contract. It keeps external systems
replaceable and keeps security and business rules in one predictable place.

### II. Per-Pharmacy Data Isolation (NON-NEGOTIABLE)
A pharmacy MUST only be able to read or change its own data.
- Every query and every mutation touching pharmacy-owned data (listings, stock, prices, feeds,
  sync logs, profiles, license documents, uploaded files) MUST be scoped by the authenticated
  pharmacy's identity, derived server-side from the session. A client-supplied pharmacy ID
  MUST NOT be trusted.
- Isolation MUST be enforced at the data-access level so that new endpoints cannot bypass it by
  forgetting a filter. Unscoped access to pharmacy-owned data is permitted only to the admin
  role and to system jobs, and MUST be explicit and auditable.
- Feed Import MUST reject any row or file whose pharmacy attribution does not match the
  submitting pharmacy.
- Unverified pharmacies MUST NOT appear in consumer search results. Consumers MAY search without
  logging in but MUST NOT gain access to any pharmacy-side or admin function.

Rationale: Pharmacies share the platform but not each other's commercial data. A leak is a
trust and security failure.

### III. Mockable Interfaces for External Adapters
Every external system (Email, Drug Reference, POS feed connector, Pharmacy License Check,
Directions, Geocoding) MUST be accessed through an adapter interface in L4.
- Each adapter MUST define its contract as an interface/abstraction owned by Pharmafind. Callers
  in L3 MUST depend on the interface, never on a vendor SDK or concrete client.
- Every adapter MUST ship with a fake/mock implementation usable in development and automated
  tests, selectable by configuration with no code changes.
- Automated tests MUST NOT call real external systems.
- The POS feed connector interface MUST support one-to-many pharmacy connections.

Rationale: The architecture states adapters can be replaced with fake versions. This makes the
project testable and demonstrable without live third-party services.

### IV. Graceful Degradation on Adapter Failure
A failure, timeout or invalid response from an external adapter MUST NOT take down unrelated
functionality or corrupt data.
- Every adapter call MUST have a bounded timeout and defined failure behavior. Failures MUST be
  caught at the adapter boundary and surfaced to L3 as typed errors.
- Required degraded behaviors: Geocoding failure → search still works by other means and the user is told location ranking
  is unavailable; during pharmacy registration or address changes, the submission is saved with
  its location marked unconfirmed and geocoding is retried, and a pharmacy MUST NOT become
  verified without confirmed coordinates; Drug Reference failure → previously cached product data is used and the
  nightly refresh is retried later; Email failure → the notification is queued and retried
  (about every 5 minutes) without losing it; POS feed failure → the last good data is kept, the
  failure is logged, and stale-sync handling (older than 24 hours triggers an alert) applies;
  License Check failure → the pharmacy stays pending and can be reviewed manually by an admin.
- A failed or partly invalid feed MUST NOT overwrite valid existing listings with bad data.
- Adapter failures MUST be logged with enough context to diagnose them, without logging secrets
  or personal data.
- An adapter being unavailable MUST be handled differently from an adapter returning a
  negative answer (no match, not found, rejected). Unavailability MUST NOT be reported to the
  user as an error in their input.

Rationale: Pharmafind depends on six outside systems that it does not control. Users must still
be able to find medicine when one of them is down.

### V. Exact Decimal Handling for Pricing
Product prices MUST be represented, stored, transferred and computed with exact decimal types.
- Binary floating-point types MUST NOT be used for prices at any layer, including database
  columns, API payloads, feed parsing and comparison or sorting logic.
- Currency and scale (decimal places) MUST be defined once and applied consistently (see
  Region conventions under Additional Constraints). Rounding rules MUST be explicit and tested.
- API payloads MUST carry prices in a lossless form (decimal string or integer minor units).
- Feed Import MUST reject prices that are non-numeric, zero, negative or exceed the defined scale.

Rationale: Inexact prices produce wrong comparisons across pharmacies, which is the core value
of the product.

### VI. Mandatory Automated Tests Before Completion (NON-NEGOTIABLE)
No feature, user story or task MAY be marked complete until automated tests exist and pass for
each of the following that apply to it:
- **Input validation**: malformed, missing, out-of-range and boundary input is rejected at L2 and
  in Feed Import (positive price, whole-number stock, existing catalog ID, required fields).
- **Data isolation**: tests show that pharmacy A cannot read or mutate pharmacy B's data through
  any endpoint or job touched by the feature, including identifier-guessing attempts.
- **Access rules**: role-based tests cover consumer (anonymous), pharmacy staff, admin, and
  unverified-pharmacy behavior, including that denied requests return the correct error.
- Tests MUST use the mock adapters from Principle III. Features involving an adapter MUST also
  have a test of the degraded behavior from Principle IV.
- Tests SHOULD be written before or alongside the implementation. The tests MUST be committed in
  the same change as the feature.

Rationale: These three areas carry the greatest security and correctness risk, so they gate
completion.

### VII. Accessibility is a Core Requirement, Not an Enhancement (NON-NEGOTIABLE)

Consumers with limited mobility, disabilities, or chronic conditions MUST be able to decide whether
a trip to the presented pharmacy/pharmacies is worthwhile before leaving home. A feature that fails this is considered not complete.

Trustworthy trip information
- Search results MUST show the exact presentation and dosage, never only a yes/no
  stock indicator.
- Every result MUST show when its pharmacy's data was last updated. Freshness is a single
  time per pharmacy, set by its most recent successful update; when it is older than
  24 hours, all of that pharmacy's results MUST be labeled as likely out of date.
- Wheelchair accessibility MUST be shown when the data is available. Missing data
  MUST NOT be presented as either "accessible" or "not accessible".
- Wheelchair accessibility is a verified claim, held to the same standard as the
  pharmacy's license. An administrator MUST review a pharmacy's accessibility value
  before consumers see it, both at registration and whenever it changes. Consumers
  MUST NOT be shown an unreviewed accessibility value.
- Accuracy takes priority over immediacy: when keeping trip information correct and
  keeping it instantly updated conflict, specs MUST choose correctness and MUST state
  what consumers see while a change is under review.
- Pharmacy name, stock status, price and presentation MUST be visible in the results
  list without extra taps.

Accessible interfaces
- Information MUST NOT be conveyed by color, icon or position alone. This includes
  stock status, stale data, verification and accessibility indicators.

Verification
- Each spec that includes a user interface MUST state accessibility acceptance criteria.
- Each plan MUST say how they will be tested, using both automated checks or more manual approaches.
- A pull request with a known violation MUST NOT be merged.
Rationale: For these users, a wasted or wrong trip has a real physical cost. A pharmacy
wrongly listed as wheelchair accessible causes exactly that trip, so accessibility claims
are reviewed like any other verified data rather than published on the pharmacy's word.

### VIII. User Safety and Informational Integrity (NON-NEGOTIABLE)
 
- Pharmafind is an information and discovery tool. It MUST NOT provide medical advice, diagnoses, dosing recommendations, or substitution suggestions presented as clinical guidance.
- Pharmacy-specific data (presentation, strength, pack size, price) MUST never be conflated with general product data, and MUST never be displayed for a different presentation than the one it belongs to.
- When two products have similar names but different active ingredients, strengths, or forms, the UI MUST make the differences unmistakable. Look-alike confusion is a safety risk, not a cosmetic issue.
- Prescription-only products MUST be clearly labeled as such. The app MUST NOT facilitate purchasing or reserving prescription-only products in any way that bypasses legal prescription requirements.
- A clear, persistent disclaimer MUST direct users to consult a pharmacist or healthcare professional for clinical questions.

Rationale: People may act on what Pharmafind shows when choosing which medicine to
travel for and buy. Confusing one strength, form or active ingredient with another can
harm their health, and a user with limited mobility may also lose a costly trip. The app
reports what pharmacies stock; clinical decisions belong to qualified professionals, so
it must present product information precisely and never appear to give medical advice.


## Additional Constraints

- **Feed contract**: Pharmacy feeds MUST use Pharmafind's standard format and identify products
  by Pharmafind catalog IDs. Non-conforming feeds are rejected, not translated.
- **Transport and authentication**: All client-to-API traffic MUST use HTTPS with JSON
  responses. Passwords MUST be stored only as salted hashes from a vetted algorithm. Secrets and
  adapter credentials MUST NOT be committed to the repository.
- **Data stores**: Relational storage with geographic support holds accounts, pharmacies,
  products, listings, sync logs and the job table. Uploaded CSV feeds and license documents live
  in File Storage.
- **Region conventions**: Prices are in US dollars (USD) with at most 2 decimal places;
  values with more decimal places are rejected, never rounded. Prices are displayed with
  exactly 2 decimal places (for example $12.50). Distances are measured and shown in miles.
  These conventions apply to every feature.
- **Technology stack**: Set by the first implementation plan
  (`specs/001-pharmacy-account-verification/plan.md`) and shared by every feature: TypeScript
  (strict) on Node.js 24 LTS; one Next.js 16.x (App Router) Progressive Web App serving the
  consumer app, pharmacy portal and admin console, with REST route handlers as L2; `zod` for
  input validation; `jose` signed sessions and Node `crypto` scrypt hashing (no auth framework);
  Tailwind CSS; Vitest, Playwright and `@axe-core/playwright` for tests; `dependency-cruiser`
  enforcing the layer rules. For this release all databases, file storage and external systems
  are in-process mocks behind Pharmafind-owned ports. Plans for later features MUST reuse this
  stack and plan 001's folder structure; changing it requires an amendment. The stack MUST
  satisfy the principles above.
- **Baseline documents**: The requirements and models under `docs/baseline/` are the starting
  reference. Features MUST NOT contradict them without an explicit, documented change.

## Development Workflow and Quality Gates

- Every plan MUST include a Constitution Check against Principles I–VIII before design and again
  after design. Violations MUST be listed in the plan's complexity/justification section.
- Every spec and task list MUST identify the layer(s) each component belongs to and the adapter
  mocks and degradation behavior required.
- Every change MUST be reviewed against this constitution before merge. Reviewers MUST block
  changes that violate a principle or lack the tests required by Principle VI.
- All tests MUST pass in automated runs before a feature is marked complete.

## Governance

This constitution supersedes other project practices. Where a spec, plan, task or habit
conflicts with it, the constitution wins until it is formally amended.

- **Amendment procedure**: Amendments are proposed as a change to this file with a written
  rationale and a note of any impact on existing specs, plans and code. They take effect when
  approved by the project team and merged. Principles marked NON-NEGOTIABLE (II and VI) require
  unanimous team approval to weaken or remove.
- **Versioning policy**: Semantic versioning. MAJOR for backward-incompatible removal or
  redefinition of a principle; MINOR for a new principle or section or materially expanded
  guidance; PATCH for clarifications and wording fixes.
- **Compliance review**: Compliance is checked in every plan (Constitution Check) and every code
  review. Unjustified deviations MUST be fixed before completion. Justified exceptions MUST be
  recorded in the plan with the reason and a rejected simpler alternative.

**Version**: 1.3.0 | **Ratified**: 2026-11-27 | **Last Amended**: 2026-11-29
