# Pharmafind (demo PWA)

Next.js (App Router) + TypeScript Progressive Web App. This is a **demo**: every database, file store
and external system (email, license registry, geocoding) is an in-process mock behind a
Pharmafind-owned interface, so it runs with no services and deploys to Vercel as-is.

This build implements feature 001 (pharmacy accounts, registration and verification) and feature 002 (pharmacy data
management: manual entry, CSV upload, automatic POS feed, dashboard and preview, stale-data alerts, product catalog).

- Run and validate: `../specs/001-pharmacy-account-verification/quickstart.md` and `../specs/002-pharmacy-data-management/quickstart.md`
- Design: `../specs/001-pharmacy-account-verification/` (spec, plan, research, data model, contracts, tasks)
- Principles: `../.specify/memory/constitution.md`
- Manual accessibility pass: `docs/accessibility-checklist.md`

## Quick start

```bash
cp .env.example .env.local     # then set SESSION_SECRET, CODE_PEPPER and CRON_SECRET (32+ characters)
npm install
npm run dev                    # http://localhost:3000
```

Feature 002 adds one secret, `FEED_SECRET` (32+ characters, encrypts feed access keys at rest); it is in `.env.example`.

| Command | What it runs |
|---|---|
| `npm run lint` / `npm run typecheck` | ESLint (incl. jsx-a11y) and TypeScript |
| `npm test` | unit, integration, contract and architecture tests (Vitest) |
| `npm run test:e2e` | Playwright end-to-end and axe-core accessibility checks (builds and starts the app) |
| `npm run build` | production build |

First time with Playwright: `npx playwright install chromium`.

## Demo accounts

Every seeded account uses the demo password from `DEMO_SEED_PASSWORD` (default `Demo-Pass1!`, demo only).

| Account | What it shows |
|---|---|
| `admin@pharmafind.demo` | Administrator: review, decide, revoke |
| `new.staff@pharmafind.demo` | Staff with no pharmacy yet (register one) |
| `pending.staff@pharmafind.demo` | Pharmacy pending review (address confirmed) |
| `verified.staff@pharmafind.demo` | Verified pharmacy, accessibility reviewed "yes" |
| `verified2.staff@pharmafind.demo` | Verified pharmacy, accessibility reviewed "no" |
| `rejected.staff@pharmafind.demo` | Rejected pharmacy with a reason; can resubmit |

Registry licenses that are "found": `PH-TX-100234` to `PH-TX-100238`; any other number is "not found".
Addresses the mock geocoder knows: see `src/data/adapters/geocoding/mock.ts` (for example
`320 Maple Dr, Lakeside, TX 75003`).

## Pharmacy data management (feature 002)

Staff open **Data** after logging in (`/portal/pharmacy/data`): dashboard, listings (manual entry), CSV upload, automatic feed,
consumer preview and the read-only product catalog.

- **Demo data**: a catalog of 40 products loaded by a real refresh from the simulated drug reference. `verified.staff` has 8
  fresh listings; `verified2.staff` has 10 listings, an enabled feed (`https://pos.demo/feeds/lakeside`) and data 30 hours old
  (so the stale check sends an alert); `pending.staff` has 3 listings.
- **Demo feed addresses**: `https://pos.demo/feeds/lakeside` and `.../harbor` (good), `.../bad-rows` (some bad rows),
  `.../wrong-format` (wrong header), `.../refuses-key` (refuses the connection), `.../never-answers` (no answer).
- **CSV**: standard format in `../specs/002-pharmacy-data-management/contracts/csv-format.md`, limited to 4 MB (Vercel body
  limit) and 10,000 rows. Every file is checked and saved inside its upload request; there is no background processing, no
  import history and no stored file. Only the latest summary of each source (CSV, feed) is kept.
- **Jobs** (demo page, or `GET /api/cron/{job}` with the bearer secret): `refresh-catalog` (nightly 03:00 UTC, retry after
  60 minutes on failure), `pull-feeds` (every 15 minutes), `check-stale-data` (every 15 minutes), plus `retry-emails`
  (every 5 minutes, also retries stale alerts). `vercel.json` declares daily schedules because Vercel Hobby cron runs at
  most daily; a plan with frequent cron is needed for the 15-minute schedules and for the 30-minute stale-alert timing
  (SC-007). The demo "run jobs" buttons run any job at once.
- **Demo controls** also switch the simulated drug reference (versions 1 to 3) and make the drug reference and the
  point-of-sale feeds unavailable or slow.

## Consumer search and compare (feature 003)

Anyone can open **Find medicine** (`/pharmacies`, also the home page button and the installed app's start page) with no login.

- **Search**: type a medicine (brand or generic, a prefix is enough) and a location (the browser's current location, or a typed address).
  Results are verified pharmacies with the medicine in stock, nearest first, **20 pharmacies per page** ("Show more pharmacies").
  Each line shows the exact presentation, price, stock status, the pharmacy's single last-updated time ("Likely out of date" after
  24 hours), the verified badge, the prescription label and the reviewed wheelchair note. Filter by wheelchair access, compare two
  to four results of the same medicine, open pharmacy details, or ask for directions.
- **Demo help** (demo mode): the search page lists the addresses the mock geocoder knows and a **Use demo location** button
  (inside the demo city) so you can try every flow without typing real data.
- **Public routes** (all `POST`, JSON, `no-store`, no cookie): `/api/public/search`, `/api/public/compare`,
  `/api/public/pharmacies/{pharmacyId}`, `/api/public/directions`. Rate limits per caller address per minute: 30 searches, 120
  other, 30 directions (override with `PUBLIC_RATE_*`, see `.env.example`).
- **Directions** use a mock adapter that returns a map link opened in the visitor's own maps app (no map SDK). It is called only
  when the visitor asks. `/demo` has a "Directions (maps) service" fault control.
- **Privacy**: the visitor's location and search words are never stored, never put in a URL and never logged; nothing is written to
  browser storage; going offline clears every result from the screen.
- Details: `../specs/003-consumer-search-compare/quickstart.md`.

## Demo controls (`DEMO_MODE=true` only)

- `/demo`: advance the demo clock, switch a simulated outside system (email, licensing registry, geocoding, drug reference, point-of-sale feeds, directions) to *unavailable* or *too slow*, choose the simulated drug reference version, run the scheduled jobs now (all, or one by name), reset the data.
- `/demo/mailbox`: the mock email outbox, to read security codes.

## Deploying to Vercel

1. Set the project's **Root Directory** to `pharmafind-app` (Framework Preset: Next.js).
2. Environment variables: `SESSION_SECRET`, `CODE_PEPPER`, `CRON_SECRET`, `FEED_SECRET` (random, 32+ characters), `DEMO_MODE` (`true` for the demo), `ADAPTER_MODE=mock`, optional `DEMO_SEED_PASSWORD`.
3. `vercel.json` pins one region and declares daily cron schedules (free plans run cron at most daily). Use the demo "Run scheduled jobs now" button for faster demos.

Mock state lives **per warm server instance** and resets on a cold start or redeploy. Use `/demo` -> "Reset demo
data" and the seeded accounts. Sessions are stateless signed cookies, so login works on any instance.
`DEMO_MODE=true` exposes the demo mailbox (which shows security codes): never enable it outside a demo.
