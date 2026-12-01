# Quickstart: Validate Consumer Search and Compare

A run-and-validate guide for feature 003, built on the app from features 001 and 002 in `pharmafind-app/` (run it as in
[001's quickstart](../001-pharmacy-account-verification/quickstart.md)). See [data-model.md](./data-model.md),
[contracts/openapi.yaml](./contracts/openapi.yaml) and [contracts/adapter-ports.md](./contracts/adapter-ports.md).

## Prerequisites

- Node.js 24 LTS and npm; nothing else (all databases and outside systems are in-process mocks). No new environment variable.

```bash
cd pharmafind-app
cp .env.example .env.local     # DEMO_MODE=true, ADAPTER_MODE=mock
npm install
npm run dev                    # http://localhost:3000/pharmacies
```

Demo data: the catalog and listings from feature 002, plus four verified pharmacies with different properties: `verified.staff`
(Main Street Pharmacy: wheelchair accessible, fresh), `verified2.staff` (Oak Avenue Drugs: not accessible, 30 hours stale),
`verified3.staff` (accessibility never reviewed, so no flag) and `verified4.staff` (reviewed accessible, a change to "no"
awaiting review; farther away). Typed addresses the mock knows are shown on the search screen in demo mode (the "Demo help" box) and on `/demo`
(for example `12 Willow Ct, Lakeside, TX 75001`; a far one in another city). No login is needed on `/pharmacies`.

## Automated checks

```bash
npm run lint
npm run typecheck
npm test                  # unit, integration, contract, architecture (incl. SC-001 with 300 generated pharmacies)
npm run test:e2e          # Playwright incl. axe-core on every consumer screen and state
```

Expected: all green. The architecture tests fail if a public route reads a cookie or calls a pharmacy-side guard, if price code uses a float function, or if location or search words reach a log line.

## Validation scenarios (each maps to a user story)

1. **Find medicine (US1)**: open `/pharmacies` not logged in. Search `cetirizine` with a typed address: verified pharmacies with stock above zero, nearest first,
   each with its distance in miles; ties alphabetical. Search `ALLERCLEAR` and `aller`: found, one line per presentation. Search `zzzz` ("no medicine matches, check
   the spelling"), then a discontinued product's name after running the reference v2 refresh (no match), then a medicine nobody stocks ("no pharmacy has it in
   stock right now", a different message). Search `a`, a 61-character term and `!!!`: refused, no results. Search with no origin: asked for a location. Use "Use demo location" (demo mode) to search from inside the city; "Use my current location" with your real position shows the outside-the-area notice. From the home page, the "Find medicine" button opens the search; an installed app opens straight on it.
2. **Trust (US2)**: each line shows pharmacy name, distance, exact dosage form, strength and pack size, price like `$12.50`, "In stock", the pharmacy's last-updated time, "Verified pharmacy",
   "Prescription only" or "Available without a prescription" and the accessibility note. `Oak Avenue Drugs` shows "Likely out of date" on every line, the others do not. Run the `pull-feeds` job from `/demo`: the stale label goes away on the next search.
   A pharmacy that is pending, rejected or revoked never appears. Revoke one in the admin console: it is gone on the next search. The pharmacist notice is on every screen.
3. **Wheelchair filter (US3)**: filter off: all four appear. Filter on: only accessible pharmacies, and "N pharmacies were left out because their accessibility is not known". Switch it without retyping. With `verified4` (change pending) the last reviewed value is used. As an administrator approve the change: the next search shows the new value.
4. **Compare (US4)**: tick two results of one medicine (different presentations allowed): the comparison table has one column per item and one row per detail, each column labelled with its pharmacy and presentation. Tick a fifth: refused with the maximum message. Tick a result of another medicine: refused, the selection is unchanged. Choose compare with one selected: asked for two. Take one out of the comparison. Open a pharmacy's details: address, phone, badge, accessibility and every matching presentation. Press the browser's Back button: from details or the comparison you return to the results (same results, focus on the results heading), and from the results to the search form; the address bar stays `/pharmacies` throughout. Refresh: the empty search form appears.
5. **Directions (US5)**: from a result, a comparison column and details, choose directions: the driving link opens the pharmacy in your own maps app (a new tab). Choose walking or transit first and the link follows. Transit to the far pharmacy: "that travel mode is not available for this trip", the address still shown. In `/demo` set Directions to unavailable: "directions are unavailable right now" with the address; everything else still works.
6. **Outside services (US6)**: in `/demo` set the address (geocoding) service to unavailable and search with a typed address: results alphabetical, no distances, a message. Search with current-location coordinates while it is down: still ranked nearest first. Type an address the service cannot find: "address not found", no results. Search from the far address: results still appear with a notice about the covered area.
7. **Protection and privacy**: send more than 30 searches in a minute: a clear "too many searches" message with a wait time; normal use is unaffected. Check the dev-server log: no location, address or search word appears. Open the browser's storage tools: nothing stored by the search. Try `/api/pharmacy/dashboard` and `/api/admin/requests` anonymously: 401.
8. **Offline (FR-029a)**: install the app, search, then go offline: results, selection and comparison disappear and the offline message appears; no stock, price or availability from the earlier search is visible. The old `GET /api/public/pharmacies` and the interim list page no longer exist.

## Accessibility check (Principle VII)

Run the e2e suite (axe-core on every screen and state). Then manually, using `pharmafind-app/docs/accessibility-checklist.md` (new section G): complete scenarios 1 to 5 using only the keyboard; repeat with a screen reader (NVDA or VoiceOver) and read the comparison table by row and column; use 200 percent zoom and 320 px width; confirm "In stock", "Verified pharmacy", "Likely out of date", the Rx label and the accessibility note are each stated in text, and that name, stock status, price and presentation are visible on every line without extra taps.

## Performance check (SC-001)

`npm test` includes a test that generates 300 verified pharmacies with about 30 listings each (not the seed) and asserts a search returns in under 5 seconds for the first and a later page.

## Vercel readiness

- No new environment variable and no new cron entry. The public routes are stateless, so any instance can answer; mock data is per warm instance (001 R-02), so use the seeded data and the demo reset.
- The service worker still ignores `/api/*` and never caches results; the offline page shows no data.
- Uptime (SC-002) is a hosting property to monitor after deployment, not something this folder measures.
