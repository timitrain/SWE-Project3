# Quickstart: Validate Pharmacy Accounts, Registration and Verification

A run-and-validate guide for feature 001. The app is built in `pharmafind-app/`. See [data-model.md](./data-model.md) for entities and
[contracts/openapi.yaml](./contracts/openapi.yaml) for the API.

## Prerequisites

- Node.js 24 LTS and npm.
- Nothing else: all databases, files and external systems are in-process mocks.

## Setup and run

```bash
cd pharmafind-app
cp .env.example .env.local        # set SESSION_SECRET, CODE_PEPPER, CRON_SECRET; keep DEMO_MODE=true, ADAPTER_MODE=mock
npm install
npm run dev                       # http://localhost:3000
```

Demo seed (documented demo-only passwords are listed in `.env.example`): one admin; staff with no
pharmacy, a pending pharmacy, a verified pharmacy (reviewed accessibility value) and a rejected pharmacy
with a reason. Use `/demo/mailbox` to read emailed security codes, and `/demo` controls to advance the
clock, switch mock adapters to a failing mode, run jobs and reset data.

## Automated checks

```bash
npm run lint
npm run typecheck
npm test                  # unit, integration, contract, architecture (layer rules)
npm run test:e2e          # Playwright incl. axe-core accessibility checks
```

Expected: all green. The architecture test fails if any file breaks the layer direction or imports an
unscoped repository.

## Validation scenarios (each maps to a user story and shows what to expect)

1. **Sign-up and sign-in (US1)**: sign up, read the code in the mailbox, confirm, log in; log out; request a
   password reset, use the new code, log in with the new password; the old password and sessions fail.
   Use a wrong, expired (advance the clock 16 minutes) and reused code: all rejected. Sign up again with a
   confirmed email: refused; with an unconfirmed email before 24 hours: replaced; advance 25 hours and run
   jobs: the unconfirmed account is gone.
2. **Register a pharmacy (US2)**: submit with a known address and a license PDF: saved as pending. Try
   missing fields, an unknown address (refused, nothing saved), a file over 4 MB and a renamed `.exe` (refused).
   Switch geocoding to "unavailable" and register: saved as pending with the address still being
   confirmed; switch it back, advance the clock 16 minutes, run jobs: location confirmed (or, if the address was not found, "Address not found, please correct it" appears with a link to correct it). A second pharmacy from the same account is refused.
3. **Administrator review (US3)**: log in as the admin; open the pending request: details, accessibility
   answer, registry result and document are shown. With a license number not in the registry, approving
   needs an override reason. While the location is unconfirmed, approving is blocked and rejecting works.
   Reject without a reason: refused. Approve: the pharmacy becomes verified. Decide the same request twice
   (two browser tabs): the second is refused. Revoke a verified pharmacy with a reason: it becomes rejected
   and leaves the public list.
4. **Status and resubmission (US4)**: as staff see pending, verified, rejected with reason. Resubmit a rejected
   pharmacy: pending again with a new request. Edit contact details of a verified pharmacy: a warning,
   then pending and hidden. Change only accessibility: stays verified, shows "accessibility change under
   review", and the public list keeps the last reviewed value until the admin approves it; a rejected
   change keeps the old value and emails the reason. Check the mailbox: rejection and revocation emails
   exist, approval sends none. Switch email to "unavailable", reject a request, switch back, advance the clock 6 minutes, run jobs: the
   email is delivered once.
5. **Consumer visibility (US5)**: the public search at `/pharmacies` (no login; feature 003 replaced the interim list and its `GET /api/public/pharmacies`) lists only verified pharmacies, each with the verified badge; pending and rejected ones never appear; status changes show on the next search (the response is never cached). See `specs/003-consumer-search-compare/quickstart.md`.
6. **Isolation (US6)**: as staff A, request staff B's pharmacy, request or document by ID: always 404 and no
   change; call any `/api/admin/*` route: 403; call pharmacy routes anonymously: 401.

## Accessibility check (Principle VII)

Run the e2e suite (axe-core on every page and state). Then, manually: complete scenarios 1, 2 and 3 using
only the keyboard; repeat with a screen reader (NVDA or VoiceOver) and at 200 percent zoom and 320 px
width; confirm every status (pending, verified, rejected, location not yet confirmed, accessibility
change under review) is stated in text.

## PWA check

Open the app in a supported browser, install it, go offline and reload: the offline page appears with no
account or pharmacy data. Confirm in the browser's storage tools that `/api/*` responses are not cached.

## Vercel readiness

- Set the Vercel project's Root Directory to `pharmafind-app`; Framework Preset: Next.js.
- Environment variables: `SESSION_SECRET`, `CODE_PEPPER`, `CRON_SECRET`, `DEMO_MODE`, `ADAPTER_MODE=mock`.
- `vercel.json` defines the cron schedules (daily on free plans; use the demo "run jobs" button for
  faster demos) and pins one region.
- Mock state lives per warm instance and resets on cold start or redeploy; use the reset control and
  the seeded accounts (research R-02).
