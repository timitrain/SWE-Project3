# Feature Specification: Consumer Search and Compare

**Feature Branch**: `003-consumer-search-compare` (no git branch created; spec directory only)

**Created**: 2026-11-28

**Status**: Draft

**Input**: User description: "Pharmafind consumer search and compare, for mobile and web, without login. Users search by brand or generic name from their current or a typed location. Results list verified pharmacies with the item in stock, nearest first, showing name, stock status, price, exact presentation and dosage, last updated, a stale label after 24 hours, a verified badge, prescription-only status, and wheelchair access when known, with an optional filter for it. Users can compare results and get directions. Show a disclaimer to consult a pharmacist. Results return in under 5 seconds for a few hundred pharmacies; 99% uptime. One city or region. No purchasing or reservations."

## Clarifications

### Session 2026-11-29

- Q: While an administrator is reviewing a change to a pharmacy's wheelchair-accessibility answer, what should consumers see for that pharmacy's accessibility? → A: The last reviewed value, until the new value is approved.
- Q: When a visitor's phone or browser is offline, should the app ever show results from an earlier search? → A: Never. Offline, the visitor sees only an offline message, with no saved results.
- Q: Can a visitor put results for different medicines into the same side-by-side comparison? → A: No. Only results with the same generic name can be compared together; different presentations of the same medicine are allowed and labeled. Selecting a different medicine is refused with a message.
- Q: When a visitor asks for directions, should the route be for driving, walking, public transit, or let them pick? → A: Driving by default, with the visitor able to choose walking or public transit before opening the route.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Find nearby pharmacies that have my medicine (Priority: P1)

A consumer (such as Lily, a busy parent, or Daniel, who has limited mobility) opens Pharmafind on a phone or a web browser, without creating an account or logging in. They type a medicine name, brand or generic, and let the app use their current location or type an address. They get a list of verified pharmacies that have it in stock, nearest first.

**Why this priority**: This is the core value of the product: knowing where to go before leaving home. Everything else in this feature refines or extends it.

**Independent Test**: With a few verified pharmacies holding a medicine at different distances, search by its brand name and by its generic name from a typed address, and confirm only verified pharmacies with the item in stock are listed, nearest first.

**Acceptance Scenarios**:

1. **Given** a visitor who is not logged in, **When** they search for a medicine by brand or generic name, **Then** they get results without being asked to sign in or register.
2. **Given** the visitor allows use of their current location, **When** they search, **Then** results are ranked nearest first from that location and each shows its distance.
3. **Given** the visitor denies location access or prefers to type an address, **When** they enter an address and search, **Then** results are ranked nearest first from that address.
4. **Given** several pharmacies stock the medicine, **When** results are shown, **Then** only pharmacies that are verified and have the item in stock (stock above zero) are listed.
5. **Given** two pharmacies at the same distance, **When** results are shown, **Then** they appear in a consistent order (alphabetical by pharmacy name).
6. **Given** a search term that matches no product, **When** the visitor searches, **Then** they are told no medicine matches that name and are asked to check the spelling.
7. **Given** a medicine that exists but that no verified pharmacy currently has in stock, **When** the visitor searches, **Then** they are told no pharmacy has it in stock right now, which is different from the "no match" message.
8. **Given** a search term that is empty, too short, too long or made only of symbols, **When** the visitor searches, **Then** it is refused with a message asking for a medicine name, and no results are shown.
9. **Given** a search term in any letter case, or with a partial name, **When** the visitor searches, **Then** matching products are found regardless of case, and a partial name matches names that start with it.

---

### User Story 2 - See exactly what each pharmacy has and trust it (Priority: P1)

Each result shows the exact item and how reliable the information is. For every pharmacy and every matching presentation, the visitor sees one line with: pharmacy name, distance, exact presentation and dosage (for example, 500 mg tablet, pack of 20, versus 250 mg/5 ml syrup), stock status, price, when the pharmacy last updated, a "verified pharmacy" badge, whether the item is prescription-only, and wheelchair access when known. If the pharmacy's data is more than 24 hours old, the result carries a clear label saying it is out of date. A short notice reminds the visitor to consult a pharmacist.

**Why this priority**: Daniel needs the exact presentation, not a yes/no, and every consumer needs to know how fresh and trustworthy a result is before travelling.

**Independent Test**: Search for a medicine sold in two presentations at two pharmacies, one with fresh data and one with data older than 24 hours, and confirm each line shows all required details, the stale label appears only on the old one, and the notice is shown.

**Acceptance Scenarios**:

1. **Given** a medicine with several presentations in stock at a pharmacy, **When** results are shown, **Then** that pharmacy has one line per presentation, each showing its own dosage form, strength, pack size, price and stock status, and not a single yes/no.
2. **Given** any result, **When** it is shown, **Then** it displays the pharmacy name, distance, presentation and dosage, stock status, price, the pharmacy's last-updated time, and a "verified pharmacy" badge.
3. **Given** a pharmacy whose last successful update was less than 24 hours ago, **When** its results are shown, **Then** no out-of-date label appears and the last-updated time is shown.
4. **Given** a pharmacy whose last successful update was more than 24 hours ago, **When** its results are shown, **Then** every one of its results is labeled as stale or likely out of date, together with the last-updated time, and the label does not rely on colour alone.
5. **Given** a product that is prescription-only, **When** it is shown, **Then** it is marked "prescription only"; a product that is not is marked as available without a prescription.
6. **Given** a pharmacy recorded as wheelchair accessible, **When** its results are shown, **Then** a wheelchair-accessible flag is shown; a pharmacy recorded as not accessible shows "not wheelchair accessible"; a pharmacy with unknown accessibility shows no flag.
7. **Given** the search screen, a results screen, the comparison view or a pharmacy detail screen, **When** it is shown, **Then** it includes a notice that information may not reflect the current stock, that prices are the pharmacy's listed retail prices and may not reflect insurance or discounts, and that the visitor should consult a pharmacist.
8. **Given** a price stored as 12.50, **When** it is shown, **Then** it is displayed exactly as $12.50 (US dollars), never rounded or altered.
9. **Given** a product that has been discontinued, **When** a visitor searches, **Then** it does not appear in results.
10. **Given** a verified pharmacy whose staff have changed its wheelchair-accessibility answer and an administrator has not yet reviewed it, **When** a visitor searches, **Then** the result shows the last reviewed accessibility value, never the new unreviewed one.
11. **Given** the administrator approves the changed answer, **When** the next search is made, **Then** the result shows the new value.
12. **Given** the wheelchair filter is on and a pharmacy has a pending, unreviewed change, **When** a visitor searches, **Then** the pharmacy is included or excluded according to its last reviewed value.

---

### User Story 3 - Show only wheelchair-accessible pharmacies (Priority: P2)

A visitor who uses a wheelchair turns on an optional filter that keeps only pharmacies known to be wheelchair accessible. The visitor is told if pharmacies were hidden because their accessibility is not known.

**Why this priority**: It matters greatly to a part of the audience, but the search works without it.

**Independent Test**: With one accessible, one not accessible and one unknown-accessibility pharmacy stocking a medicine, search with the filter on and off and confirm which appear.

**Acceptance Scenarios**:

1. **Given** the filter is off (the default), **When** the visitor searches, **Then** accessible, not-accessible and unknown-accessibility pharmacies all appear.
2. **Given** the filter is on, **When** the visitor searches, **Then** only pharmacies recorded as wheelchair accessible appear.
3. **Given** the filter is on and some otherwise matching pharmacies have unknown accessibility, **When** results are shown, **Then** the visitor is told how many pharmacies were left out because their accessibility is unknown.
4. **Given** the filter is on and no accessible pharmacy has the item, **When** the visitor searches, **Then** they are told none was found with the filter on and can turn it off.
5. **Given** results are showing, **When** the visitor turns the filter on or off, **Then** the list updates without retyping the search.

---

### User Story 4 - Compare results side by side (Priority: P2)

A visitor picks several results and sees them side by side: pharmacy, presentation and dosage, stock status, price, distance, last updated (with any stale label), prescription-only status and accessibility. They can open a single pharmacy to double-check its details.

**Why this priority**: Comparing options is the main reason to use an aggregator instead of calling around, but a ranked list already delivers the basic value.

**Independent Test**: Select two or three results, open the comparison, and confirm every selected item is shown side by side with all details. Open one pharmacy and confirm its details, address and contact information.

**Acceptance Scenarios**:

1. **Given** a list of results, **When** the visitor selects between two and four results and chooses compare, **Then** the selected items are shown side by side with all their displayed details, without having to search again.
2. **Given** the visitor has selected the maximum number of results, **When** they try to select another, **Then** they are told the maximum and nothing else changes.
3. **Given** only one result is selected, **When** the visitor chooses compare, **Then** they are asked to select at least two.
4. **Given** a comparison, **When** the visitor removes an item, **Then** it disappears from the comparison and the rest remain.
5. **Given** any result, **When** the visitor opens that pharmacy's details, **Then** they see the pharmacy's name, address and contact details, its verified badge and accessibility, and every matching presentation with dosage, stock status, price and last-updated time.
6. **Given** compared items with different presentations of the same medicine, **When** shown, **Then** each is clearly labeled with its own presentation so the prices are not mistaken as being for the same item.
7. **Given** one result is already selected, **When** the visitor tries to select a result for a medicine with a different generic name, **Then** the selection is refused with a message that only the same medicine can be compared, and the existing selection is unchanged.
8. **Given** a search that matched several different medicines, **When** the visitor selects results, **Then** they can start a comparison from any one medicine's results and cannot add results of another medicine to it.

---

### User Story 5 - Get directions to a pharmacy (Priority: P2)

From a result, a comparison or a pharmacy's details, the visitor can ask for directions to that pharmacy from their current or typed location, and is taken to a map route.

**Why this priority**: It completes the journey from finding the item to going to get it, but the address alone lets the visitor get there.

**Independent Test**: From a result, choose directions and confirm a route from the search location to the chosen pharmacy is offered. Make the directions service fail and confirm the pharmacy address is still shown with a message.

**Acceptance Scenarios**:

1. **Given** a result, a comparison item or a pharmacy detail screen, **When** the visitor chooses directions, **Then** they are given a route or map link from their search location to that pharmacy.
2. **Given** the directions service fails or is unavailable, **When** the visitor asks for directions, **Then** they are told directions are unavailable right now and the pharmacy's address is still shown for use in any map app.
3. **Given** the visitor chose directions for one pharmacy, **When** the route is shown, **Then** it is for that pharmacy and not another one from the list.
4. **Given** the visitor asks for directions without choosing a travel mode, **When** the route is offered, **Then** it is for driving.
5. **Given** the visitor chooses walking or public transit before opening the route, **When** the route is offered, **Then** it is for the chosen mode.
6. **Given** the directions service cannot provide a route for the chosen mode (for example no transit option), **When** the visitor asks, **Then** they are told that mode is not available for this trip and can pick another mode, and the pharmacy's address is still shown.

---

### User Story 6 - Search still works when outside services have problems (Priority: P2)

If the location or directions service is down, the visitor can still search. Results appear, and the visitor is told what is limited.

**Why this priority**: It keeps the product useful when a service it depends on has an outage.

**Independent Test**: Make the location service fail and confirm a search by name still returns results, with a message that distance ranking is unavailable. Make directions fail and confirm results still show.

**Acceptance Scenarios**:

1. **Given** the visitor typed an address and the location service is unavailable, **When** they search, **Then** results are still returned, ordered alphabetically by pharmacy name, with a clear message that nearest-first ordering is not available and no distances are shown.
2. **Given** the visitor allowed current location (coordinates already known), **When** the location service is unavailable, **Then** ranking still works because the address service is not needed.
3. **Given** the typed address cannot be understood by the location service, **When** the visitor searches, **Then** they are told the address could not be found and asked to retype or use their current location, and no results are shown.
4. **Given** the directions service is unavailable, **When** results are shown, **Then** results appear normally and only the directions action is affected (see User Story 5).

---

### Edge Cases

- The visitor is far outside the covered city or region: results still appear ordered by distance, and a notice says Pharmafind currently covers only its area and distances may be long.
- The visitor has neither allowed location nor typed an address: the search is not run; they are asked to allow their current location or type an address, and no results are shown until they do.
- A pharmacy is verified but has no listing for the medicine, or has stock of zero: it does not appear.
- A pharmacy loses verified status while a visitor is looking at results: the next search or refresh no longer shows it, and opening its details shows it is no longer available.
- Two pharmacies have the same name: they are told apart by address on every screen.
- A pharmacy's accessibility answer is changed and awaiting administrator review: consumers keep seeing the last reviewed value until the change is approved.
- The same product is matched by both its brand and generic name: it appears once, not twice.
- A search matches many different products (for example, a very short common word): results are grouped by pharmacy and shown a page at a time, and the visitor can narrow the search by typing more of the name.
- Data changes between searching and comparing: comparison shows the data from the results the visitor is looking at, and a refresh shows the latest.
- A very large number of searches in a short time from the same source: further searches are slowed with a clear message rather than failing silently.
- A price or details are missing for a listing: the line is not shown rather than shown incomplete.
- The device or browser has no network connection: the visitor is told they are offline instead of seeing an empty or broken screen. No results from an earlier search are shown while offline, and the visitor can search again once back online.

## Requirements *(mandatory)*

### Functional Requirements

**Search**

- **FR-001**: The system MUST let anyone search for a medicine by brand name or generic name on both mobile and web, without logging in and without collecting personal details.
- **FR-002**: The system MUST validate the search term and refuse empty, too short, too long, or symbols-only input with a clear message, returning no results.
- **FR-003**: Matching MUST ignore letter case and MUST match names that begin with the typed text for both brand and generic names. A product matched by both names MUST appear once.
- **FR-004**: One search term MAY match several products (presentations); all of them MUST be searched, and results MUST NOT be limited to a single presentation.
- **FR-005**: The system MUST distinguish and message separately: (a) no product matches the name; (b) a product matches but no verified pharmacy has it in stock; (c) the search term is invalid.

**Location and ranking**

- **FR-006**: The search origin MUST be either the visitor's current location, with their permission, or an address they type. If current location is denied or unavailable, the visitor MUST be able to type an address instead. A search with neither a current location nor a typed address MUST NOT be run; the visitor MUST be asked to provide one.
- **FR-007**: Results MUST be ordered nearest first by distance from the search origin, with ties broken alphabetically by pharmacy name, and each result MUST show its distance (in miles, measured in a straight line).
- **FR-008**: If the typed address cannot be located, the system MUST say so and ask for a new address or current location, and MUST NOT show results ranked from a wrong place.
- **FR-009**: If the location service is unavailable and the visitor typed an address, the system MUST still return results ordered alphabetically by pharmacy name with a clear message that distance ordering is unavailable.
- **FR-010**: The visitor's location MUST be used only to answer the current search and MUST NOT be stored, logged, or linked to the visitor; except that it is passed to the directions service when the visitor asks for directions, and only then.

**Which pharmacies and products appear**

- **FR-011**: Results MUST include only pharmacies with status "verified" (see the accounts and verification feature) and only listings with stock above zero for products that are not discontinued (see the data management feature). A pharmacy whose status changes MUST stop or start appearing(whichever one applies) within 1 to 2 minutes.
- **FR-012**: Results MUST be grouped by pharmacy, with one line per matching presentation, so a pharmacy that has several presentations shows each separately.
- **FR-013**: Results MUST be shown a page at a time when long (the nearest pharmacies first, with a way to see more), and a long list MUST NOT slow the first page.
- **FR-014**: A listing with missing price, product details or pharmacy details MUST NOT appear in results.

**What each result shows**

- **FR-015**: Every result line MUST show: the product's brand name and generic name, pharmacy name, distance (when known), exact presentation (dosage form, strength and pack size), stock status, price, the pharmacy's last-updated time, and a "verified pharmacy" badge.
- **FR-015a**: When a search matches more than one distinct medicine (different generic name or active ingredients), results MUST make the difference unmistakable: each line names its medicine, and lines for different medicines MUST NOT be presented as interchangeable or compared as equivalent.
- **FR-016**: Every result MUST show the product's prescription-only status as "prescription only" or "available without a prescription".
- **FR-017**: Every result MUST show wheelchair access as follows: a flag when the pharmacy is recorded as accessible, a "not wheelchair accessible" note when recorded as not accessible, and nothing when unknown.
- **FR-017a**: Consumers MUST only ever be shown a wheelchair-accessibility value that an administrator has reviewed. While a change to the value is awaiting review, results, comparisons, details and the wheelchair filter MUST use the last reviewed value, and MUST switch to the new value only once it is approved. A pharmacy that has never had a reviewed value MUST show no flag (as for unknown).
- **FR-018**: When a pharmacy's last successful update is more than 24 hours old, every one of its results MUST carry a label saying the data is stale or likely out of date, along with its last-updated time. The label MUST NOT depend on colour alone.
- **FR-019**: Prices MUST be shown exactly as stored, in US dollars with two decimal places (for example $12.50), with no rounding or alteration.
- **FR-020**: Every consumer screen (search, results, comparison and pharmacy details) MUST show a persistent notice that information may not reflect the current stock, that prices are listed retail prices and may not reflect insurance or discounts, and that the visitor should consult a pharmacist.

**Accessibility filter**

- **FR-021**: The visitor MUST be able to turn on an optional filter that keeps only pharmacies recorded as wheelchair accessible, and it MUST be off by default. With the filter on, pharmacies with unknown or "not accessible" status MUST NOT be shown.
- **FR-022**: When the filter hides pharmacies only because their accessibility is unknown, the system MUST tell the visitor how many were hidden for that reason.
- **FR-023**: Changing the filter MUST update the results without the visitor retyping their search.

**Compare and details**

- **FR-024**: The visitor MUST be able to select between two and four results and view them side by side, showing every detail from FR-015 to FR-018, without searching again. Selecting more than four MUST be refused with a message. All results in one comparison MUST share the same generic name; selecting a result with a different generic name MUST be refused with a message, leaving the existing selection unchanged.
- **FR-025**: The visitor MUST be able to open a pharmacy's details showing its name, address, contact details, verified badge, accessibility, and every matching presentation with dosage, stock status, price and last-updated time.
- **FR-026**: Each item in a comparison MUST be labeled with its own presentation (dosage form, strength and pack size), and the system MUST NOT present prices of different presentations as directly equivalent.

**Directions**

- **FR-027**: From a result, a comparison item or a pharmacy detail screen, the visitor MUST be able to get directions from the search origin to that pharmacy, delivered as a route or map link. Driving MUST be the default travel mode, and the visitor MUST be able to choose walking or public transit before opening the route. If no route exists for the chosen mode, the visitor MUST be told so and be able to pick another mode.
- **FR-028**: If the directions service is unavailable, the system MUST say so, show the pharmacy's address, and leave all other functions working.

**Quality and protection**

- **FR-029**: The system MUST return results for a region with up to a few hundred registered pharmacies in under 5 seconds, and MUST be available at least 99% of the time.
- **FR-029a**: When the visitor's device has no connection, the app MUST show a clear offline message and MUST NOT show stock, price or availability information from any earlier search, whether in the app, in a comparison, or in an installed copy of the app.
- **FR-030**: The system MUST limit excessive repeated searches from the same source, with a clear message, so that normal use is unaffected.
- **FR-031**: Consumers MUST be able to use search, results, compare and directions only; they MUST NOT be able to reach any pharmacy-side or administrator function, and results MUST NOT expose any private pharmacy data (such as feed settings, import files, license documents or staff details).
- **FR-032**: The system MUST NOT provide purchasing, ordering or reserving of any product.
- **FR-033**: Every consumer screen (search, results, comparison, pharmacy details, directions) MUST meet WCAG 2.2 Level AA in mobile and desktop browsers, including full keyboard use with visible focus, use with a screen reader, and larger text. The comparison view MUST be readable by a screen reader as a table with labeled rows and columns. Stock, stale, verified, accessibility and prescription status MUST NOT be conveyed by colour, icon or position alone; each MUST also be stated in text. In the results list, pharmacy name, stock status, price and presentation MUST be visible without extra taps.
- **FR-034**: When an outside service (location, directions) fails, the system MUST keep every unaffected function working and tell the visitor in plain words what is limited.

### Key Entities *(include if feature involves data)*

- **Search**: One request by a visitor. Search term, origin (current or typed location), accessibility filter on or off. It is not stored.
- **Product (catalog entry)**: One exact presentation of a medicine: catalog ID, brand name, generic name, dosage form, strength, pack size, prescription-only status, discontinued or not. Read-only here.
- **Pharmacy**: A registered pharmacy. Name, address, location, contact details, wheelchair accessibility (yes, no, unknown), verification status, and one last successful update time for the whole pharmacy.
- **Listing**: A verified pharmacy's offer of one product: stock, price.
- **Result Line**: What the visitor sees for one pharmacy and one presentation: pharmacy details, product presentation, stock status, price, distance, last-updated time, stale label, badge, prescription-only status, accessibility flag.
- **Comparison Selection**: Two to four result lines the visitor chose to view side by side. It is not stored.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Results appear in under 5 seconds for a region with up to 300 registered pharmacies.
- **SC-002**: The search is available at least 99% of the time in any month.
- **SC-003**: In a timed walkthrough, a tester who has not used the app before can go from opening it to seeing nearby pharmacies with a common medicine in under 1 minute, and from there to a comparison and directions in under 2 more minutes, without help.
- **SC-004**: In 100% of tested searches, every listed pharmacy is verified, has the item in stock, and is ordered nearest first (or alphabetically when distance is unavailable and the visitor was told).
- **SC-005**: In 100% of tested cases, a pharmacy that is pending, rejected or revoked, a discontinued product, and a zero-stock listing never appear.
- **SC-006**: In 100% of tested results, the shown presentation, dosage, price, last-updated time and prescription-only status match the stored data exactly, and prices are never rounded.
- **SC-007**: In 100% of tested cases, results from pharmacies not updated in more than 24 hours carry the stale label, and results from others do not.
- **SC-008**: With the wheelchair filter on, 100% of the pharmacies shown are recorded as accessible, and the visitor is told how many were hidden for unknown accessibility.
- **SC-009**: A visitor can compare any two to four results and open a pharmacy's details in under 30 seconds after seeing results.
- **SC-010**: When the location or directions service is unavailable, 100% of tested searches still return results (or a clear message for an address that cannot be found), never a blank or broken screen.

## Assumptions

- This feature depends on the accounts and verification feature (only verified pharmacies appear) and the data management feature (stock, price, catalog products, discontinued status, and the pharmacy-level last-updated time). Each result shows the pharmacy's single last-updated time, and all of a pharmacy's results are labeled stale together after 24 hours.
- Stock status means "in stock" for every listed result, because only items with stock above zero are listed. Exact stock counts are not shown, since data can be up to 24 hours old.
- "A few hundred pharmacies" is taken as up to 300 for performance checks.
- The first page of results shows the nearest 20 pharmacies, with more available on request. There is no distance cut-off inside the covered region.
- Distances are straight-line miles, not driving or walking distances.
- Name matching is by beginning of the brand or generic name. Matching by active ingredient, alternate brand names, typo correction and suggestions is out of scope for this release.
- Narrowing results by dosage form or strength is out of scope. The visitor reads the presentation on each line and can type more of the name.
- The accessibility filter keeps only pharmacies recorded as accessible. A pharmacy with unknown accessibility is excluded when it is on, and the visitor is told how many.
- Up to four results can be compared at once.
- Wheelchair accessibility values are reviewed by an administrator before consumers see them (constitution Principle VII). This feature only displays reviewed values; the review workflow itself, and what staff and administrators see while a change is pending, belong to the accounts and verification feature, which needs updating to match.
- All prices are in US dollars with at most two decimal places, per the constitution's Region conventions and the data management feature.
- The wording of the pharmacist notice is finalized in planning, but it MUST cover the points in FR-020.
- Consumers have no accounts and no saved searches, favourites, history or notifications in this release.
- Mobile and web are delivered as one Progressive Web App: the same application runs in mobile and desktop browsers and can be installed to a phone's home screen, with the same search, results, compare and directions everywhere. Separate native mobile apps are out of scope for this release.
- Purchasing, ordering, reserving, insurance checking and live inventory are out of scope.
- The initial release covers a single city or region, as set out in the baseline requirements.
- External systems (the location and address service and the maps and directions service) are accessed through replaceable adapters that fail gracefully, per the project constitution.

## Baseline Deviations

| Baseline source | Baseline says | This spec says | Reason | Revisit |
|---|---|---|---|---|
| docs/baseline/pharmafind_requirements_doc.md (vision: "a mobile and web application") | A mobile and web application, with no delivery form named | One Progressive Web App that runs in mobile and desktop browsers and can be installed on a phone; no separate native apps | One codebase for both platforms within the project timeline; an installed PWA still gives a phone app experience | Future release: native apps if needed |
| docs/baseline/sequence_diagrams/seq_diagram1_p1.mmd (Step B, geocoding) | Typed addresses are always geocoded; no path for the geocoding service failing | If the location service is unavailable for a typed address, results are still returned in alphabetical order with a notice that distance ordering is unavailable (FR-009) | Constitution Principle IV requires graceful degradation | None |
| docs/baseline/sequence_diagrams/seq_diagram1_p1.mmd (final step, "no pharmacies found") | One "no pharmacies found" result | Separate messages for no matching product, no verified pharmacy with it in stock, and an invalid search term (FR-005) | Tells the visitor whether to fix the spelling or try later | None |
| docs/baseline/sequence_diagrams/seq_diagram1_p1.mmd and seq_diagram1_p2.mmd (`distance in km`) | Distances in kilometres | Distances in miles (FR-007) | Constitution Region conventions set miles for the US region | None |
