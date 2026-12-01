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

## Demo controls (`DEMO_MODE=true` only)

- `/demo`: advance the demo clock, switch a simulated outside system (email, licensing registry, geocoding, drug reference, point-of-sale feeds) to *unavailable* or *too slow*, choose the simulated drug reference version, run the scheduled jobs now (all, or one by name), reset the data.
- `/demo/mailbox`: the mock email outbox, to read security codes.

## Deploying to Vercel

1. Set the project's **Root Directory** to `pharmafind-app` (Framework Preset: Next.js).
2. Environment variables: `SESSION_SECRET`, `CODE_PEPPER`, `CRON_SECRET`, `FEED_SECRET` (random, 32+ characters), `DEMO_MODE` (`true` for the demo), `ADAPTER_MODE=mock`, optional `DEMO_SEED_PASSWORD`.
3. `vercel.json` pins one region and declares daily cron schedules (free plans run cron at most daily). Use the demo "Run scheduled jobs now" button for faster demos.

Mock state lives **per warm server instance** and resets on a cold start or redeploy. Use `/demo` -> "Reset demo
data" and the seeded accounts. Sessions are stateless signed cookies, so login works on any instance.
`DEMO_MODE=true` exposes the demo mailbox (which shows security codes): never enable it outside a demo.
