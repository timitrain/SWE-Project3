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

## F. Pharmacy data screens (feature 002)

Run these with the keyboard only, then with a screen reader (NVDA or VoiceOver), then at 200% zoom and 320 CSS px. Use `verified2.staff@pharmafind.demo` (stale data, an enabled feed) and `pending.staff@pharmafind.demo` (not visible to consumers).

- [ ] **Listings:** the product search, product list, stock and price fields are all reachable and labelled; an invalid save moves focus to the error summary, which names the field (stock or price); the save confirmation is announced.
- [ ] **CSV upload:** the file input has a visible label and instructions; "Checking your file…" is announced while the request runs; the summary announces Accepted, Rejected or Failed in words.
- [ ] **Rejected rows table:** the screen reader reads the caption, the column headers (Row, Column, Why it was rejected) and each row; the reason names the row and the column; paging buttons are labelled.
- [ ] **Automatic feed:** the test result (Connected, refused, could not be reached) is announced; "unavailable" is not worded as a mistake in the staff member's input; the stored key is read as a mask with its last four characters only.
- [ ] **Dashboard:** Fresh or Out of date is read as text; the last update time and its source (manual entry, CSV upload, automatic feed) are read; the latest feed attempt (Succeeded or Failed) and the latest import summaries are read; a failed attempt is shown beside the last finished summary.
- [ ] **Preview:** the table is read with its caption; stock status (In stock or Out of stock), price with two decimals, presentation and Prescription only or Over the counter are read per row; "Consumers cannot see these listings yet" and its reason are read for a pending pharmacy.
- [ ] **Catalog:** the results table is read with its caption; Prescription only or Over the counter, Active or Discontinued are read; there are no edit controls.
- [ ] **Reflow and zoom:** at 200% zoom and 320 CSS px the tables scroll inside their own container and no page-level horizontal scrolling appears.
- [ ] **Target size and contrast:** buttons and fields are at least 24x24 CSS px; the status text on the dashboard and import summary has enough contrast in forced-colours mode.

| Journey (feature 002) | Screen reader | Keyboard | Zoom/reflow | Notes |
|---|---|---|---|---|
| Manual entry | | | | |
| CSV upload with rejected rows | | | | |
| Connect an automatic feed | | | | |
| Dashboard and preview | | | | |
| Catalog search | | | | |

## G. Consumer screens (feature 003)

Run these on `/pharmacies` (no login) with the keyboard only, then with a screen reader (NVDA or VoiceOver), at 200% zoom and at 320 CSS px. In demo mode use "Use demo location".

- [ ] **Search form:** the medicine and address fields are labelled; the location button announces what happens; the browser's location permission prompt can be answered by keyboard and a refusal is explained in words.
- [ ] **Focus on each view's heading:** after Search, Compare, Pharmacy details and the browser's Back button, focus lands on the new view's heading and it is read aloud.
- [ ] **Results:** every line is read with pharmacy name, presentation, stock status, price, last-updated text and verified badge without extra steps; "Likely out of date", "Prescription only" and the wheelchair notes are read as words.
- [ ] **Compare checkboxes:** each is labelled with the pharmacy and presentation; a refused selection is announced and focus moves to the message.
- [ ] **Comparison table:** the screen reader reads the caption, the column headers (pharmacy, address, presentation) and each row header, so a value is read by row and column.
- [ ] **Directions:** the travel mode group is read with its legend; the result link says it opens in a new tab; failure messages include the pharmacy address.
- [ ] **Offline message:** going offline moves focus to the message, which is read aloud; no earlier result remains.
- [ ] **Zoom and reflow:** at 200% zoom and 320 CSS px nothing is cut off; the comparison table scrolls inside its own container.
- [ ] **Target size:** every control is at least 24x24 CSS px.
- [ ] **Nothing by colour alone:** every status (stale, accessible, prescription, errors) is also text.

| Journey (feature 003) | Screen reader | Keyboard | Zoom/reflow | Notes |
|---|---|---|---|---|
| Search and results | | | | |
| Wheelchair filter | | | | |
| Compare and details | | | | |
| Directions | | | | |
| Offline and degraded messages | | | | |
