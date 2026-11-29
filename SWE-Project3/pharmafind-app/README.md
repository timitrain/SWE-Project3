# Pharmafind (demo PWA)

Next.js (App Router) + TypeScript Progressive Web App. This is a **demo**: every database, file store
and external system (email, license registry, geocoding) is an in-process mock behind a
Pharmafind-owned interface, so it runs with no services and deploys to Vercel as-is.

This build implements feature 001: pharmacy accounts, registration and verification.

- Run and validate: `../specs/001-pharmacy-account-verification/quickstart.md`
- Design: `../specs/001-pharmacy-account-verification/` (spec, plan, research, data model, contracts, tasks)
- Principles: `../.specify/memory/constitution.md`
- Manual accessibility pass: `docs/accessibility-checklist.md`

## Quick start

```bash
cp .env.example .env.local     # then set SESSION_SECRET, CODE_PEPPER and CRON_SECRET (32+ characters)
npm install
npm run dev                    # http://localhost:3000
```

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

## Demo controls (`DEMO_MODE=true` only)

- `/demo`: advance the demo clock, switch a simulated outside system to *unavailable* or *too slow*, run the scheduled jobs now, reset the data.
- `/demo/mailbox`: the mock email outbox, to read security codes.

## Deploying to Vercel

1. Set the project's **Root Directory** to `pharmafind-app` (Framework Preset: Next.js).
2. Environment variables: `SESSION_SECRET`, `CODE_PEPPER`, `CRON_SECRET` (random, 32+ characters), `DEMO_MODE` (`true` for the demo), `ADAPTER_MODE=mock`, optional `DEMO_SEED_PASSWORD`.
3. `vercel.json` pins one region and declares daily cron schedules (free plans run cron at most daily). Use the demo "Run scheduled jobs now" button for faster demos.

Mock state lives **per warm server instance** and resets on a cold start or redeploy. Use `/demo` -> "Reset demo
data" and the seeded accounts. Sessions are stateless signed cookies, so login works on any instance.
`DEMO_MODE=true` exposes the demo mailbox (which shows security codes): never enable it outside a demo.
