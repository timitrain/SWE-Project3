# Implementation Plan: Consumer Search and Compare

**Branch**: `003-consumer-search-compare` (no git branch; spec directory only) | **Date**: 2026-11-30 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-consumer-search-compare/spec.md`

## Summary

Anyone, with no login, searches for a medicine by brand or generic name from their current location or a typed
address, and sees verified pharmacies that have it in stock, nearest first, one line per presentation with
exact presentation, price, last-updated time, stale label, verified badge, prescription-only status and
reviewed wheelchair access. They can filter to wheelchair-accessible pharmacies, compare two to four results
of the same medicine side by side, open a pharmacy's details and get directions by a link to their own maps app.

Technical approach: **extend the existing `pharmafind-app/`** (features 001 and 002); same stack, **no new
runtime dependency and no map SDK**. The feature adds only:

- A **Directions adapter** (port + mock with fault modes), called only when the visitor asks for directions;
  it returns a map link (an ordinary URL), never a map or route data.
- **L3 search, compare, details and directions logic** (`logic/search`) and **four public routes** (no login).
- **One consumer screen** that replaces the interim verified-pharmacy page and its route.

Everything else is reused: 001's verified-only visibility (`logic/pharmacy/visibility.ts`) and Geocoding
adapter, 002's catalog, `logic/listings/consumer-view.ts` and the single pharmacy-level last-updated time,
the `RateLimiter`, `Disclaimer`, `StatusText`, the PWA shell, the composition container and the demo controls.

Three design rules shape the API and the screen:

- **Each search is one request with no follow-up state** (in-memory data is per Vercel instance): paging,
  the wheelchair filter, comparison and details are each a complete, independent request.
- **The visitor's location is never in a URL, never logged and never stored** (FR-010): location-carrying
  requests are `POST` bodies, and log redaction covers location and search fields.
- **Back works inside the one-page app without exposing anything**: moving between search, results, comparison and
  details adds a browser history entry holding only the view name (`history.pushState({ view })`, no location, term or
  selection), so Back returns to the previous view with its in-memory data. A refresh or a new tab starts a fresh search.
  On every view change, including Back, keyboard focus moves to the new view's heading (FR-033).

## Technical Context

**Language/Version**: TypeScript 5.9 strict on Node.js 24 LTS (unchanged).

**Primary Dependencies**: Next.js 16.4.6 App Router, React 19.3.1, `zod` 4, Tailwind 4 (all from 001). **No new runtime dependency**: distance uses a small haversine function; the directions link is built with the platform `URL` class; no map or routing library is used.

**Storage**: Mock only. No new table: Search, Result Line and Comparison Selection are never stored. L4 gains a read-only **public projection** (verified pharmacies with in-stock listings, public fields only) and a catalog **name-prefix match**; both read the existing in-memory tables.

**Testing**: Vitest (unit, integration, contract, architecture), Playwright and `@axe-core/playwright`, all against mock adapters and the demo clock. SC-001 is tested with 300 **generated** pharmacies inside the test, not the seed.

**Target Platform**: Vercel serverless, installable PWA, mobile and desktop browsers. Per-instance mock state (001 R-02).

**Project Type**: Web application, one Next.js project (unchanged).

**Performance Goals**: A search over 300 verified pharmacies returns in well under 5 seconds (SC-001); the first page (20 pharmacies) never waits for later pages (FR-013); compare, details and directions answer in under 1 second at demo scale.

**Constraints**: Stateless requests (nothing carried between requests on the server); no consumer data stored or logged; the service worker never caches `/api/*` or search results; one new adapter only; Vercel request limits are irrelevant (small JSON bodies).

**Scale/Scope**: Up to 300 verified pharmacies, a catalog of about 40 products in the demo. 1 consumer screen with 4 in-page views (search, results, comparison, details), 4 public endpoints, 1 new adapter, 0 new jobs.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (second column).*

| Principle | Gate | Before research | After design |
|---|---|---|---|
| I. Strict layered architecture | Search ranking, verification gating, compare rules in L3; L2 validates and rate-limits only; L1 holds no business rules; directions and geocoding only through L4 adapters | PASS (approach) | PASS: ranking, filtering, paging, stale labelling, the compare rules (two to four, same medicine) and the directions rules are in `src/logic/search`; routes only validate the request shape, apply the rate limit and call L3. Even the compare selection limit is enforced by asking L3 (`POST /api/public/compare`), not by a rule in the screen. No new dependency edge. |
| II. Per-pharmacy isolation | Consumers never reach pharmacy-side or admin functions; no private data in results; unverified pharmacies never appear | PASS (approach) | PASS: consumer data comes only from a narrow read-only public projection that selects verified pharmacies and public fields (it is not `UnscopedAccess`, which stays admin and system only); the response types have no field for feed settings, imports, license documents or staff data and a contract test checks the exact key set; pharmacy IDs in public requests are public identifiers that resolve only to verified pharmacies (otherwise the same 404 as a missing one). |
| III. Mockable adapters | Interface owned by Pharmafind, mock shipped, chosen by configuration, no real calls in tests | PASS | PASS: `DirectionsAdapter` (`port.ts` + `mock.ts`, fault modes `unavailable` and `slow`); Geocoding reused with consumer test addresses added to its mock; both default to mocks. |
| IV. Graceful degradation | Geocoding down → search still works, user told ranking unavailable; Directions down → address still shown | PASS (approach) | PASS: typed address with geocoding unavailable → alphabetical results, no distances, clear message; coordinates given → geocoding not needed; unfindable address → no results and a message; directions unavailable or no route for a mode → message plus the pharmacy address; all via `callAdapter` timeouts; unavailable is never reported as the visitor's mistake. |
| V. Exact decimal pricing | No floats for prices; lossless; two decimals | PASS (approach) | PASS: prices come from `formatPrice(priceCents)` (002) and travel as decimal strings; nothing sorts or compares by a price float; the existing no-float architecture test is extended to the new price-carrying files. |
| VI. Mandatory tests | Input validation, isolation, access rules, degraded behaviour, committed with the feature | PASS (approach) | PASS: matrix in research R-14: term, origin, address, page and compare-item validation; verified-only, stock, discontinued and private-field exposure; anonymous access and denial of every pharmacy-side route; geocoding and directions fault modes; rate limiting; SC-001 with 300 generated pharmacies. |
| VII. Accessibility | Exact presentation, one freshness time and stale label, reviewed accessibility only, nothing by colour alone, plan says how it is tested | PASS | PASS: one line per presentation; the pharmacy's single last-updated time and a text stale label; last reviewed wheelchair value only (a never-reviewed pharmacy shows no flag); every state in text; comparison is a real table with row and column headers; tested by axe on every screen and state, keyboard-only flows, a 320 px reflow test and a manual screen-reader checklist (R-12). |
| VIII. User safety and integrity | No medical advice; presentation never conflated; look-alike products unmistakable; Rx labelled; persistent disclaimer; no purchasing | PASS | PASS: each line names its brand, generic name and full presentation; different medicines are labelled and cannot be compared together (the server refuses); "Prescription only" or "Available without a prescription" on every line; the existing persistent disclaimer already covers all three required points; no ordering or reserving exists. |

Additional constraints: HTTPS and JSON; prices in USD with two decimals; distances in miles; no secrets added; no new runtime dependency. No gate is failed. Design deviations are listed under Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/003-consumer-search-compare/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output
│   ├── openapi.yaml     # Public REST API (L1 to L2 contract)
│   └── adapter-ports.md # Directions port, public projection, catalog prefix match
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

New and changed files inside the existing `pharmafind-app/` tree (`+` new, `~` changed, `-` removed):

```text
pharmafind-app/
├── src/
│   ├── app/
│   │   ├── page.tsx                              # ~ home page: the public card becomes "Find medicine" and leads to search
│   │   ├── manifest.ts                           # ~ start_url '/pharmacies', so the installed app opens on search
│   │   ├── (consumer)/pharmacies/page.tsx        # ~ REPLACED: the interim list becomes the search screen
│   │   └── api/public/
│   │       ├── pharmacies/route.ts               # - REMOVED (interim GET list)
│   │       ├── pharmacies/[pharmacyId]/route.ts  # + POST pharmacy details
│   │       ├── search/route.ts                   # + POST search
│   │       ├── compare/route.ts                  # + POST compare (select check and view)
│   │       └── directions/route.ts               # + POST directions link
│   ├── presentation/
│   │   ├── forms/PublicPharmacyList.tsx          # - REMOVED (interim)
│   │   └── search/                               # + SearchApp, SearchForm, ResultsList, CompareTable, PharmacyDetails, DirectionsPanel, DemoSearchHelp (DEMO_MODE only), public-api.ts
│   ├── interface/http/                           # + public-schemas.ts (request shapes), public-limits.ts (rate limit by source)
│   ├── logic/
│   │   ├── search/                               # + search-term.ts, geo.ts, origin-resolver.ts, result-builder.ts, search-service.ts, compare-service.ts, details-service.ts, directions-service.ts
│   │   ├── listings/consumer-view.ts             # ~ extended: result line, freshness label, accessibility text (shared with the 002 preview)
│   │   └── pharmacy/visibility.ts                # ~ extended: verified listings and one verified pharmacy, public fields only
│   ├── data/
│   │   ├── adapters/directions/                  # + port.ts, mock.ts
│   │   ├── adapters/geocoding/mock.ts            # ~ consumer test addresses added
│   │   ├── adapters/fault-injection.ts           # ~ 'directions' added
│   │   └── db/                                   # ~ ports.ts (public projection, catalog prefix match), memory/public-directory.ts, memory/catalog-repository.ts, seed.ts + seed-data.ts (two more verified pharmacies)
│   ├── shared/                                   # ~ config.ts (public rate limits, page size, compare limits, region, demo origins), logger.ts (redact location and search fields)
│   └── composition/container.ts                  # ~ wire the four services and the Directions adapter
└── tests/                                        # new unit, integration, contract, architecture, e2e and a11y files
```

**Structure Decision**: Extend the existing tree in place; every new folder sits in the layer the baseline
architecture assigns it (Search and Compare in L3, Directions adapter in L4, public routes in L2). The consumer
experience is **one page** (`/pharmacies`) with in-page views, so the visitor's location stays in memory in the
browser tab and never has to appear in a URL. The interim page and route are deleted, not kept beside the new ones
(001 plan Structure Decision).

## Changes to earlier features

| Item | Change | Why |
|---|---|---|
| 002 `consumer-view.ts` | The no-prescription label becomes "Available without a prescription" (was "Over the counter") and the module gains the result-line, freshness and accessibility helpers | FR-016 wording, and one function so the staff preview and consumer search cannot disagree. 002's preview screen, `dashboard.test.ts` and `Preview.tsx` follow |
| 001 interim page, route and component | `(consumer)/pharmacies/page.tsx` replaced; `api/public/pharmacies/route.ts` and `PublicPharmacyList.tsx` deleted | 001 plan Structure Decision. 001's `public.contract.test.ts`, `us5-public.spec.ts`, `visibility.test.ts` expectations move to the new search, and 001's quickstart scenario 5 is updated |
| 001 seed | Two more verified pharmacies (`verified3.staff`, `verified4.staff`) with listings and different accessibility values | The demo needs accessible, not accessible, unknown and pending-review accessibility, near and far, fresh and stale |
| `SessionNav` | Link text "Verified pharmacies" becomes "Find medicine" | The page is now the search |
| 001 home page (`src/app/page.tsx`) | The "For the public" card says "Find medicine", explains that visitors can search for a medicine near them without an account, and its button "Find medicine" leads to `/pharmacies` | The home page still described the interim verified-pharmacy list |
| PWA manifest (`src/app/manifest.ts`) | `start_url` becomes `/pharmacies` (`scope` stays `/`) | An installed app should open on search, the product's main purpose; staff and administrators still reach their pages from the navigation |
| Demo aids (DEMO_MODE only) | The search screen shows a `DemoSearchHelp` box: the typed addresses the Geocoding mock knows, offered as suggestions for the address field, and a "Use demo location" button that fills the origin with fixed coordinates inside the demo city. `/demo` lists the same addresses. Both are absent when `DEMO_MODE` is off | Arbitrary typed addresses are unknown to the mock, and a real "current location" is far outside the fictional city, so without these the demo would show only "address not found" or the outside-the-area notice (research R-15) |

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Constitution "Data stores": in-memory mocks | Same demo justification as plans 001 and 002 | A real database needs hosting and secrets the demo excludes; the ports are relational-shaped |
| Read-only searches use `POST` with a JSON body, which is unusual for REST | FR-010: the visitor's location and search words must not appear in URLs, which servers, proxies and the hosting platform log | A `GET` with the location in the query string would log it and could be cached; hashing or truncating it still logs a trace |
| Consumer reads of other pharmacies' listings go through a dedicated public projection | Search must read many pharmacies' in-stock listings; Principle II allows unscoped access only for admins and jobs | Using `UnscopedAccess` would stretch "explicit and auditable" to every anonymous search and put an audit row behind each one; the projection exposes only public fields of verified pharmacies, so it cannot leak private data |
