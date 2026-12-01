# Phase 0 Research: Consumer Search and Compare

All items from the Technical Context are resolved; no `NEEDS CLARIFICATION` remains. This feature extends the
app built for features [001](../001-pharmacy-account-verification/plan.md) and
[002](../002-pharmacy-data-management/plan.md); decisions made there (layers, mock database, ports and mocks,
fault injection, demo controls, PWA shell) are reused and not repeated.

## R-01: Stateless public API, and keeping the visitor's location out of URLs and logs

- **Decision**: Four public routes, all `POST` with a JSON body and `Cache-Control: no-store`, no login:
  `/api/public/search`, `/api/public/compare`, `/api/public/pharmacies/{pharmacyId}` and `/api/public/directions`.
  Each request carries everything it needs (term, origin, filter, page, selected items) and is answered from
  the data at that moment; the server remembers nothing between requests. The browser keeps the search origin,
  the selection and the results in memory only (never in `localStorage`, cookies or the URL).
  - **Browser history**: each move between the in-page views (search, results, comparison, details) calls
    `history.pushState({ view })` with the view name only; a `popstate` handler shows the previous view from the data already in
    memory, so Back goes from details or the comparison to the results and from the results to the search form. No location, term,
    selection or result ever enters the history state or the URL (the address bar stays `/pharmacies`). If the in-memory data is gone
    (refresh, new tab, back from another site), the screen shows the empty search form. Rejected alternative: query parameters or
    a hash for each view (would put the search in the URL and history, against FR-010).
  - Origin is `{ kind: 'coords', lat, lng }` (current location) or `{ kind: 'address', address }` (typed). The search
    response returns the **resolved coordinates** so later requests (compare distances, directions) never need to
    geocode again and the typed address is not re-sent.
  - Logging: the `handle` wrapper logs no bodies; `shared/logger.ts` redaction gains `lat`, `lng`, `latitude`,
    `longitude`, `origin`, `address`, `line1`, `postalCode`, `term` and `q`, so even an accidental field never
    reaches a log line. The rate limiter keys on the caller's address only, in memory, with no location.
  - The visitor's location reaches an outside system in only two ways: the typed address goes to the Geocoding
    adapter for that one search, and coordinates go to the Directions adapter when the visitor asks for directions
    (FR-010).
- **Rationale**: FR-010, the "single request, no follow-up state" requirement (in-memory data is per Vercel instance)
  and FR-029a. A `GET` would put the location in a URL that platforms and proxies log and may cache.
- **Alternatives**: `GET` with query parameters (logs and caches location); a server-side search session with a
  cursor (state on one instance, lost on another); storing the origin in a cookie (stored and sent on every request).

## R-02: Search term validation and name matching

- **Decision**: The term is trimmed and runs of spaces collapsed (user input, not feed data). Rules: 2 to 60
  characters after trimming, at least one letter or digit, only letters, digits, spaces and `- ' . / ( ) %`; anything else is refused with
  a message asking for a medicine name. Matching is case-insensitive and **starts-with** on the brand name or the
  generic name (FR-003), over active catalog products only (discontinued never match). A product matched by both its
  brand and generic name is one product (it is matched once by catalog ID). New catalog port method
  `matchByNamePrefix(term)` returns the matched active products; the staff search from 002 (substring, includes
  discontinued) is unchanged.
- **Outcomes** (FR-005): `no_product_match` (no active product starts with the term), `none_in_stock` (products
  matched but no verified pharmacy has any in stock), `results`, and with the filter on `none_accessible`
  (stock exists but no accessible pharmacy). An invalid term is a 422 validation error, not an outcome.
- **Rationale**: Spec assumptions (name beginning only, no ingredient or typo matching) and FR-002, FR-003.
- **Alternatives**: Substring matching (matches "tab" inside unrelated names, noisy); fuzzy matching (out of scope).

## R-03: Reading other pharmacies' listings: a public projection, not unscoped access

- **Decision**: `PublicDirectory` (L4, from 001) gains two read-only methods used by `VisibilityService` (L3):
  `listingsFor(catalogIds)` returns, for **verified pharmacies only** and listings with stock above zero, one row
  per listing with only public fields: pharmacy id, name, address, phone, optional public contact email,
  confirmed coordinates, administrator-**reviewed** accessibility value (never the claimed or pending one), the
  pharmacy's last counting-update time and first-verification time (raw inputs for freshness), and the listing's
  catalog ID, stock and price in cents. `pharmacy(id)` returns the same pharmacy fields for one verified pharmacy
  (or nothing). L3 decides everything else (ranking, labels, grouping).
  - A listing with a missing price, an unknown or discontinued product, or a pharmacy without coordinates, name or
    address is skipped (FR-014).
  - Nothing in the projection type can carry a license number, feed setting, import, owner or claimed-but-unreviewed value.
- **Rationale**: Principle II allows unscoped access only for admins and jobs and requires it to be auditable; an anonymous
  search needs a different, narrower door whose output type cannot hold private data. Verified-only gating stays in
  one place (001's visibility service).
- **Alternatives**: `UnscopedAccess.forActor('system:search')` with an audit row per search (an audit entry per anonymous
  request, and a path that could return private fields); copying data into a search index (state to keep in step).

## R-04: Distance, ranking, paging and the covered region

- **Decision**: Distance is the haversine straight-line distance in miles from the origin to the pharmacy's coordinates
  (coordinates are not prices, so ordinary numbers are fine). Order: distance ascending, then pharmacy name
  (case-insensitive), then pharmacy ID, so equal distances are always in the same order (FR-007). Displayed to one
  decimal ("1.2 miles"). Results are **grouped by pharmacy**; a **page is 20 pharmacies** (nearest first); the response
  carries `page`, `pageCount` and `totalPharmacies`. Paging is stateless: the client asks for page N and the server
  recomputes the same ordering (data can shift between requests; that is acceptable and stated to the visitor only
  when it changes the order, which it never does within one request). Lines inside a pharmacy are ordered by
  generic name, brand name, strength, pack size, then catalog ID.
  Covered region: configuration `regionCenter` (the demo city) and `regionRadiusMiles` (40); an origin farther than
  that gets a notice that Pharmafind covers only its area and distances may be long, and results still appear.
- **Rationale**: FR-007, FR-013, assumptions on page size and no cut-off, the far-outside-the-region edge case.
- **Alternatives**: A server cursor (state); a database geo query (the real database is out of scope); a distance cut-off (spec says none).

## R-05: Freshness, stale label, accessibility value: reuse 002 and 001

- **Decision**: `logic/listings/consumer-view.ts` (002) gains the shared helpers for consumers: the result line, the
  freshness text and the accessibility text, so the staff preview and consumer search are the same code (002 R-10).
  - **Last updated** is the pharmacy's single time (latest counting update, else first verification). Older than 24
    hours: every one of its lines carries "Likely out of date" plus the time, in text (FR-018, SC-007). A pharmacy with
    no recorded time at all is shown as "No update recorded. Likely out of date."
  - **Accessibility** uses only the reviewed value: `yes` → "Wheelchair accessible"; `no` → "Not wheelchair accessible";
    `unknown`, never reviewed, or a change awaiting review that has no earlier reviewed value → no flag. While a change is under review the
    last reviewed value is used by lines, comparison, details and the filter (FR-017a); approval switches it on the next search.
  - **Prescription label** for consumers: "Prescription only" or "Available without a prescription" (FR-016). This replaces
    002's "Over the counter" label in the shared module and in the staff preview.
  - **Stock status** is always "In stock" on a listed line (only stock above zero is listed); exact counts are never sent.
- **Rationale**: FR-015 to FR-019, FR-017a and Principle VII.
- **Alternatives**: A second consumer-only formatter (the preview could drift from search).

## R-06: Typed addresses, the Geocoding adapter and degraded behaviour

- **Decision**: The typed address is four fields (street, city, state, ZIP) matching the existing `Address` shape and
  the Geocoding port; city and state are pre-filled with the covered region and editable. The mock gains **consumer
  test addresses** (several inside the city, one far away) beside the pharmacy addresses. Outcomes (all through `callAdapter`):
  - `ok` → coordinates, results ranked by distance.
  - `no_match` → 422 `address_not_found`, no results, asks the visitor to retype or use their current location (FR-008).
  - `unavailable` → search still runs, results ordered alphabetically by pharmacy name (then address), **no distances**, and
    a message that nearest-first ordering is unavailable (FR-009, Principle IV); `distanceAvailable` is false.
  - Coordinates supplied (current location) → the address service is never called, so an outage does not matter (US6 scenario 2).
  - Neither origin → 422 `origin_required`, the search is not run (FR-006). Coordinates outside −90..90 and −180..180 are refused.
- **Rationale**: FR-006 to FR-009, FR-034, constitution Principle IV.
- **Alternatives**: One free-text address field (the port takes a structured address; free text would need a parser, which is a normalization layer the team ruled out).

## R-07: Compare: server-enforced rules, no stored selection

- **Decision**: The selection lives only in the browser tab. Every selection change and the comparison view go to
  `POST /api/public/compare` with `{ items: [{pharmacyId, catalogId}], origin?, purpose }`. L3 enforces: at most four;
  at least two when `purpose` is `view`; all items share the **same generic name** (a different one is refused with a message and the
  client keeps the old selection); each item must still be a verified pharmacy's in-stock listing, else
  `compare_item_unavailable`. The response is the side-by-side data: for each item the pharmacy, full presentation,
  stock status, price, distance (when `origin` carries coordinates), last-updated and stale label, Rx label and
  accessibility, so the view always shows current data and nothing is looked up from a saved search. Different
  presentations of one medicine are allowed and each column is labelled with its own presentation (FR-026).
  The table is a real HTML table: one column per item (header: pharmacy and presentation), one row per attribute (row headers).
- **Rationale**: FR-024, FR-026, US4 scenarios 2 to 8, Principle I (rules in L3, not in the screen), the stateless rule.
- **Alternatives**: Selection rules in the browser (a business rule in L1); a saved comparison on the server (state).

## R-08: Directions adapter and the map link

- **Decision**: `DirectionsAdapter.getRoute({ origin, destination, mode })` returns `AdapterResult<{ url, mode }>`. `ok` = a
  link; `no_match` = no route for that mode; `unavailable` = the service could not answer. The mock builds a public
  map-link URL (the documented `https://www.google.com/maps/dir/?api=1&origin=…&destination=…&travelmode=…` form) with the
  platform `URL` class, so opening it uses the visitor's own maps app or browser; no SDK, key or script is loaded. Mock rules: driving
  and walking always succeed; **transit has no route when the straight-line distance exceeds 15 miles**; fault modes `unavailable` and `slow`
  (adapter name `directions`). Travel modes: `driving` (default), `walking`, `transit`, chosen before opening the route (FR-027).
  - Called **only** when the visitor presses a directions action. The destination is looked up by pharmacy ID among verified
    pharmacies (never taken from the request), so the route is for that pharmacy and no other (US5 scenario 3).
  - The response is HTTP 200 with an `outcome`: `route` (link and mode), `service_unavailable` (message + the pharmacy address), or
    `mode_unavailable` (message + address, visitor picks another mode). A pharmacy that is no longer verified is the same 404 as a missing one.
  - When the search origin has no coordinates (geocoding was down), the typed address text is passed as the origin text.
- **Rationale**: FR-027, FR-028, FR-034, "no map SDK" and constitution Principles III and IV.
- **Alternatives**: Embedding a map widget (SDK, key, privacy); computing routes ourselves (out of scope).

## R-09: Rate limiting

- **Decision**: Reuse `RateLimiter` (001) from the public routes through `interface/http/public-limits.ts`. Keys use the
  caller's address plus the route group; limits are configuration values (defaults per minute: search 30, compare and
  details 120, directions 30). Exceeding a limit returns 429 with `Retry-After` and a clear message; the screen shows it in
  text and keeps the current results (FR-030). The address string is held in memory only and is never logged.
- **Rationale**: FR-030 "normal use is unaffected": 30 searches a minute is far above human use.
- **Alternatives**: A platform firewall rule (not part of this folder, can't be tested here).

## R-10: Offline, the service worker and "never show earlier results"

- **Decision**: The existing service worker already ignores `/api/*` and never caches pages with data, and it answers failed
  navigations with the offline page, which shows no data (001 R-10). This feature adds: results, selection and comparison
  exist only in React state; when a request fails because the browser is offline (the API client reports a network error) or
  the browser fires the `offline` event, the screen **clears** results, selection and comparison and shows the offline message
  in text; the visitor searches again when back online. Nothing is written to any browser storage.
- **Rationale**: FR-029a and the 2026-11-29 clarification (never show earlier results offline).
- **Alternatives**: Caching the last results for offline reading (spec forbids it).

## R-11: Performance and availability (SC-001, SC-002)

- **Decision**: One search is: prefix-match the catalog (tens of products), read the matching in-stock listings of verified
  pharmacies from memory, compute distances, sort, slice the first 20 pharmacies and build lines only for that slice. The
  integration test **generates 300 verified pharmacies with about 30 listings each** through the data layer (not the seed)
  and asserts the search returns in under 5 seconds (it should take milliseconds), including with the nearest page and a later page.
  Availability (SC-002) is a hosting property: the app is stateless per request, so any instance can answer; measuring uptime is an operations task and is
  listed as an open item, not built.
- **Rationale**: SC-001 and FR-029; the user asked for generated data in a test.
- **Alternatives**: Seeding 300 pharmacies (slows every demo start and every test); a precomputed index (state to keep consistent).

## R-12: Accessibility testing (Principle VII, FR-033)

- **Decision**: Same approach as 001 R-08 and 002 R-11, extended:
  - **Automated**: axe-core on the search form (idle, validation error, no origin, address not found), results (normal, stale, filter
    hiding unknown-accessibility pharmacies, none accessible, no product match, none in stock, distance unavailable, far from region, rate limited, offline),
    comparison (table), selection-refused message, pharmacy details, directions (route, service unavailable, mode unavailable).
  - **Keyboard-only e2e**: search by typing an address, filter on and off, select two results, open the comparison, open details, open directions.
    Each result has a labelled checkbox ("Compare <pharmacy> <presentation>"); focus moves to the results heading after a search, to the heading of the new view on every view change (including Back),
    to the message after a refusal, and back to the triggering control when a view is closed; changes are announced in `aria-live` regions.
  - **Text states**: "In stock", "Verified pharmacy", "Likely out of date", "Prescription only", "Available without a prescription",
    "Wheelchair accessible", "Not wheelchair accessible" are words, never colour or icon alone; name, stock status, price and presentation are visible on each line without extra taps (FR-033).
  - **320 px reflow test** and **manual checklist** (`docs/accessibility-checklist.md` section G: screen reader reading the comparison table by row and column, 200 percent zoom, target size, current location permission prompt).
- **Rationale**: The constitution requires each plan to say how accessibility is tested, with automated and manual checks.

## R-13: Layer enforcement for the new folders

- **Decision**: Existing dependency-cruiser rules cover the new paths. Additions: only `logic/search` and `logic/listings` import the new haversine and result-builder modules; routes under `app/api/public` do not import `data` or `logic` directly except through `composition` and the service types (as other routes); the public routes must not call the pharmacy-side guards and must not read cookies (architecture test: no `guards.` and no `cookies` in `app/api/public`); the no-float-price scan covers `logic/search` and `logic/listings` result code.
- **Rationale**: Principles I and II; a violation becomes a failing test.

## R-14: Test matrix (Principle VI)

- **Input validation**: term too short, too long, empty, whitespace, symbols only, control characters, mixed case, partial; coordinates out of range or missing one; typed address with a missing field or too long; page zero, negative, huge or non-integer; compare items missing, duplicated, more than four, malformed IDs; directions mode outside the three; non-JSON bodies; unknown fields.
- **Which pharmacies and products appear (SC-004, SC-005)**: pending, rejected, revoked pharmacy never appears; discontinued product never appears; zero-stock listing never appears; a pharmacy that loses verified status drops out on the next search and its details become the 404; the same product matched by brand and generic appears once; two pharmacies with the same name are told apart by address.
- **Exactness and labels (SC-006, SC-007)**: presentation, price (two decimals, 12.50 stays 12.50), last-updated and Rx label equal the stored data; stale at exactly 24 hours (not stale) and just over (stale); all of a pharmacy's lines stale together; reviewed accessibility only, the pending change ignored until approved, never-reviewed shows no flag; filter shows only `yes`, hidden-unknown count correct, `none_accessible` outcome.
- **Ranking and paging**: nearest first, equal distance alphabetical, 20 per page, later page correct, SC-001 with 300 generated pharmacies.
- **Degraded behaviour (SC-010)**: geocoding unavailable and slow → alphabetical, no distances, message; coordinates given with geocoding down → still ranked; address not found → 422, no results; directions unavailable, slow and no-route-for-mode → messages with the address and no effect on search.
- **Isolation and privacy**: the exact key set of every public response (no license, feed, import, owner, claimed accessibility, version or internal ID fields); pharmacy-side and admin routes still 401/403 for anonymous callers; no login or cookie is required or read; location, term and address never appear in log output (spy on stdout) and the limiter key holds only the address of the caller.
- **Compare and details**: two to four allowed, one refused for view, five refused, a different generic name refused with the old selection unchanged, different presentations of one medicine allowed and labelled, an item that stopped being available refused, distances present only with coordinates.
- **Rate limiting**: the 31st search in a minute is 429 with `Retry-After`, normal use unaffected, the window recovers with the demo clock.
- **Offline and PWA**: the service worker still ignores `/api/*` (existing test) and the offline page shows no data; a simulated offline request clears results, selection and comparison.

## R-15: Demo and seed additions

- **Decision**: The Geocoding mock gains consumer test addresses (three origins inside the city, one far away in another city) and
  addresses for two new seeded pharmacies. The seed adds `verified3.staff` (accessibility never reviewed, so no flag) and `verified4.staff`
  (reviewed "yes" with a pending change to "no" under review, farther away), each with listings of the common demo medicines including one at
  stock 0. With the existing two, the demo has fresh and stale data, accessible, not accessible, unknown and pending-review accessibility, near and far.
  `/demo` gains the Directions fault toggle; the "run jobs" list is unchanged. The 300-pharmacy data is generated in the test only.
- **Demo aids (DEMO_MODE only)**: the browser's real current location is far outside the fictional city, and typed addresses work only if
  the Geocoding mock knows them. So when `DEMO_MODE` is on, the search screen shows a `DemoSearchHelp` box with (a) the known test
  addresses as suggestions for the address field and (b) a "Use demo location" button that supplies fixed coordinates inside the city
  (from config, sent as a normal `coords` origin, so the server path is the same as real current location). Nothing is stored and
  nothing extra is logged. `/demo` lists the same addresses. With `DEMO_MODE` off, neither appears and "Use my current location" is the
  only location shortcut.
- **Rationale**: Every acceptance scenario can be shown in minutes without waiting a day, from any computer, without knowing the mock's address table.

## R-16: Wording of the pharmacist notice

- **Decision**: Keep the existing `Disclaimer` text verbatim. It already says information may not reflect current stock, prices are listed retail prices that may not reflect insurance or discounts, and to consult a pharmacist or healthcare professional (FR-020). It sits in the shared layout footer, so every consumer screen (search, results, comparison, details, directions, offline) carries it persistently.
- **Rationale**: The spec left the wording to planning but fixed the three points; the existing text covers them and is already tested.
- **Alternatives**: A second consumer-only notice (two notices on one page, risk of drift).
