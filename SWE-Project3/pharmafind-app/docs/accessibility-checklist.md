# Manual accessibility checklist (plan T114, research R-08, SC-010)

Automated checks (axe-core on every page and state, the contrast unit test, keyboard-driven end-to-end
runs) are part of `npm test` and `npm run test:e2e`. This checklist covers what they cannot: screen
readers, zoom and reflow, target size and focus visibility. Run it before sign-off, for each of the four
journeys: **sign-up**, **registration**, **administrator decision** and **password reset**.

Record the date, tester, browser and screen reader at the bottom.

## Setup

1. `npm run dev` (or the deployed demo), `DEMO_MODE=true`. Open `/demo` and click "Reset demo data".
2. Read security codes at `/demo/mailbox`.
3. Demo accounts and the shared demo password are listed in `.env.example`.

## A. Screen reader (NVDA on Windows with Firefox or Chrome, or VoiceOver on macOS/iOS with Safari)

For each journey, complete it without looking at the screen.

- [ ] The page title announces the page (for example "Create a pharmacy staff account | Pharmafind").
- [ ] A skip link ("Skip to main content") is the first stop and moves focus to the main content.
- [ ] Landmarks are announced: banner, navigation "Main", main, content info/notice.
- [ ] Every form field announces its label, "required" where needed, and its hint (for example the password rule).
- [ ] After a failed submit, the error summary is announced ("There is a problem") and focus is on it; each error names the field in words.
- [ ] A field with an error announces "invalid" and its error text ("Error: ...").
- [ ] Status is announced in words, never only a colour or icon: "Verification status: Pending / Verified and live / Rejected", "Address still being confirmed", "Address not found, please correct it", "Registry result: License found / not found / unavailable", "Accessibility change under review".
- [ ] The decision radios announce "Approve" and "Reject" and the reason fields appear with their labels; the "approval not available" explanation is read before the disabled option.
- [ ] Tables (administrator request list) announce the caption, column headers and row headers; the link text says which pharmacy it is for.
- [ ] Success and failure messages after an action (decision recorded, password changed, code sent) are announced without moving focus away unexpectedly.
- [ ] The security-code field accepts paste and the platform's code autofill (`autocomplete="one-time-code"`).

## B. Keyboard only (no mouse)

- [ ] Every control is reachable with Tab/Shift+Tab in a logical order, and operable with Enter or Space.
- [ ] Focus is always visible (a thick blue outline), including on links, radios, checkboxes, selects and the file input.
- [ ] No keyboard trap anywhere; Escape is not needed to leave anything.
- [ ] Pressing Enter in a form field submits the form.

## C. Zoom, reflow and text size

- [ ] At 200% browser zoom nothing is cut off and no information is lost.
- [ ] At 400% zoom / 320 CSS px width the page reflows to one column with no horizontal scrolling (tables may scroll inside their own container).
- [ ] With text size increased to 200% (browser text-only zoom or OS setting) all labels and buttons remain readable and usable.
- [ ] With "reduce motion" on, nothing animates.

## D. Target size and contrast spot-checks

- [ ] Buttons, links in navigation, inputs, selects, radios and checkboxes have a touch target of at least 24x24 CSS px (buttons and fields are 44 px tall).
- [ ] With Windows High Contrast / forced colours on, borders, focus outlines and status text remain visible.
- [ ] Information is conveyed in text as well as colour for: verification status, location status, registry result, accessibility review state, errors.

## E. Mobile (installed PWA)

- [ ] The app installs to the home screen and opens standalone.
- [ ] Journeys work with TalkBack (Android) or VoiceOver (iOS).
- [ ] Offline, the app shows only the "You are offline" page, with no saved pharmacy or account information.

## Sign-off

| Journey | Screen reader | Keyboard | Zoom/reflow | Notes |
|---|---|---|---|---|
| Sign-up | | | | |
| Registration | | | | |
| Administrator decision | | | | |
| Password reset | | | | |

Tester: ______  Date: ______  Browser / screen reader: ______
