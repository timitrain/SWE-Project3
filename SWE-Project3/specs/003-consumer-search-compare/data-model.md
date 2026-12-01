# Data Model: Consumer Search and Compare

This feature **stores nothing**. Search, Result Line and Comparison Selection are request and response shapes
(the spec's Key Entities say they are not stored); Product, Pharmacy and Listing are the entities of features
[001](../001-pharmacy-account-verification/data-model.md) and [002](../002-pharmacy-data-management/data-model.md),
**referenced, not redefined**. What is new is (1) the L4 **public projection** that exposes only public fields of
verified pharmacies, (2) the L3 view types the routes return, and (3) a few configuration values. Layer ownership:
projection rows are L4, view types are L3. Prices are decimal strings built from integer cents with `formatPrice`
(002 R-03); distances and coordinates are ordinary numbers.

## L4 public projection (read-only, public fields only)

### PublicListingRow

One row per in-stock listing of a verified pharmacy. There is no field for a license number, feed setting, import,
owner account, claimed or pending accessibility value, version, or any private data.

| Field | Type | Rules |
|---|---|---|
| pharmacyId | string | Pharmacy.id; a public identifier |
| name | string | Pharmacy.name |
| address | `{ line1, city, state, postalCode }` | Pharmacy.address |
| phone | string | Pharmacy.phone |
| contactEmail | string \| null | Pharmacy.contactEmail (the optional public contact email) |
| location | `{ lat, lng }` | Pharmacy.location; rows with no confirmed location are not produced (FR-014) |
| accessibilityReviewed | `yes` \| `no` \| `unknown` \| null | Pharmacy.accessibilityReviewed only; never `accessibilityClaimed` or `accessibilityPendingReview` (FR-017a) |
| lastCountingSyncAt | instant \| null | Latest SyncRecord of the pharmacy with `counts` true (002) |
| firstVerifiedAt | instant \| null | Decision time of the pharmacy's first approved registration or resubmission request (001) |
| catalogId | string | Listing.catalogId |
| stock | integer | Listing.stock; always above zero in a row |
| priceCents | integer | Listing.priceCents; rows with a missing or non-positive price are not produced |

Filter applied by the projection: `Pharmacy.verificationStatus = verified`, `Listing.stock > 0`, and the product is in
the requested catalog IDs. The catalog product (brand name, generic name, dosage form, strength, pack size,
prescription-only, status) is read from the existing catalog and joined in L3; a discontinued or unknown product
produces no line.

### PublicPharmacyRow (details)

The same pharmacy fields as above (no listing fields), returned for one pharmacy only when it is verified; otherwise nothing,
which the route reports as the same 404 as a pharmacy that does not exist.

## L3 request and response shapes

### SearchRequest (not stored)

| Field | Type | Rules |
|---|---|---|
| term | string | Trimmed, spaces collapsed; 2 to 60 characters; at least one letter or digit; only letters, digits, spaces and `- ' . / ( ) %` (FR-002) |
| origin | `{ kind: 'coords', lat, lng }` or `{ kind: 'address', address }` | Required (FR-006). `lat` −90 to 90, `lng` −180 to 180. `address` has `line1` (1 to 120), `city` (1 to 80), `state` (2 letters), `postalCode` (5 digits, optional 4-digit extension) |
| accessibleOnly | boolean | Default false (FR-021) |
| page | integer | 1 or more, default 1, at most 1,000 |

### SearchResponse

| Field | Type | Rules |
|---|---|---|
| outcome | `results` \| `no_product_match` \| `none_in_stock` \| `none_accessible` | See research R-02; invalid input is a 422 error, not an outcome |
| message | string \| null | Plain-language text for every outcome other than `results` |
| origin | `{ lat, lng }` \| null | The resolved search origin; null when a typed address could not be located by an unavailable service |
| distanceAvailable | boolean | False when a typed address could not be geocoded because the service was unavailable (FR-009) |
| notices | string[] | Plain-language notices: distance ordering unavailable, far outside the covered region |
| filter | `{ accessibleOnly, hiddenUnknownAccessibility }` | `hiddenUnknownAccessibility` counts pharmacies left out only because their reviewed accessibility is unknown or missing (FR-022) |
| medicines | string[] | Distinct generic names matched, so each line can be told apart (FR-015a) |
| page, pageSize, pageCount, totalPharmacies | integers | `pageSize` is 20 pharmacies (FR-013) |
| pharmacies | PharmacyGroup[] | Nearest first; alphabetical when distances are unavailable |

### PharmacyGroup

| Field | Type | Rules |
|---|---|---|
| pharmacyId, name | string | Same-name pharmacies are told apart by `address` on every screen |
| address | `{ line1, city, state, postalCode }` | |
| phone, contactEmail | string, string \| null | Public contact details |
| distanceMiles, distanceText | number \| null, string \| null | One decimal ("1.2 miles"); null when unavailable (FR-007) |
| verifiedBadge | `"Verified pharmacy"` | Always present: every row is verified (FR-015) |
| accessibility | `{ state: yes \| no \| null, text: string \| null }` | Text "Wheelchair accessible" or "Not wheelchair accessible"; null state and text when unknown, never reviewed, or no reviewed value (FR-017, FR-017a) |
| lastUpdated | instant \| null | The pharmacy's single last-updated time (002 FR-019a) |
| stale | boolean | True when `lastUpdated` is more than 24 hours before now, or missing (FR-018) |
| freshnessText | string | "Last updated …" or "Likely out of date: last updated …"; stated in words, never colour alone |
| lines | ResultLine[] | One per matching in-stock presentation, ordered by generic name, brand, strength, pack size, catalog ID (FR-012) |

### ResultLine

| Field | Type | Rules |
|---|---|---|
| catalogId | string | The line is identified by `pharmacyId` + `catalogId` |
| medicine | string | The generic name; lines for different medicines are never presented as interchangeable (FR-015a) |
| brandName, genericName | string | |
| dosageForm, strength, packSize | string | The exact presentation, always shown (never only "in stock") |
| prescriptionOnly | boolean | |
| prescriptionLabel | `"Prescription only"` \| `"Available without a prescription"` | FR-016 |
| stockStatus | `"In stock"` | Exact counts are never sent |
| price | string | Decimal string with exactly two decimals ("12.50"); displayed "$12.50" |

### CompareRequest / CompareResponse (not stored)

Request: `items` (list of `{ pharmacyId, catalogId }`), optional `origin` (coordinates only, for distances), `purpose` (`select` or `view`).
Rules: at most four; at least two for `view`; no duplicates; every item shares one generic name; every item must still be a verified pharmacy's in-stock listing.
Response: `medicine` (the shared generic name) and `items`, each a ComparedItem = PharmacyGroup fields (without `lines`) + one ResultLine + `distanceMiles`/`distanceText`.
Refusals (all 422 with a plain message): `compare_too_few`, `compare_too_many`, `compare_different_medicine`, `compare_duplicate`, `compare_item_unavailable`.

### DetailsRequest / DetailsResponse

Path `pharmacyId` (public), body `term` (same rules as search) and optional `origin`. Response: the pharmacy (name, address, phone, contact email, verified badge, accessibility, last updated, stale and freshness text, distance when coordinates were given) and `lines` (every matching in-stock presentation). A pharmacy that is not verified: 404, the same as a missing one (edge case "loses verified status").

### DirectionsRequest / DirectionsResponse

Request: `pharmacyId`, `origin` (coordinates, or the typed address when no coordinates are known), `mode` (`driving` default, `walking`, `transit`).
Response (200): `outcome` = `route` (`url`, `mode`), `service_unavailable` (message), or `mode_unavailable` (message); always with the pharmacy's `address` so the visitor can use any map app (FR-028). The destination always comes from the verified pharmacy, never from the request.

## Rules and flow

```text
visitor --POST /api/public/search--> L2 validate + rate limit
   -> L3 SearchService: validate term -> match catalog by name prefix -> resolve origin
        (coords | geocode via adapter) -> VisibilityService.listingsFor(catalog IDs)  [verified, in stock, public fields]
        -> build lines (consumer-view) -> filter accessible -> distance + order -> page of 20 pharmacies
   <- SearchResponse (nothing remembered)
visitor selects / compares  --POST /api/public/compare-->  L3 rules (2 to 4, same generic name, still available)
visitor opens details       --POST /api/public/pharmacies/{id}-->  L3 (verified only)
visitor asks directions     --POST /api/public/directions-->  L3 -> DirectionsAdapter (only now)
```

## Configuration values (additions to `AppConfig`)

`publicRateLimit` (window seconds and limits per minute for search, other and directions), `searchPageSize` (20), `compareMin` (2),
`compareMax` (4), `termMinLength` (2), `termMaxLength` (60), `regionCenter` (the demo city), `regionRadiusMiles` (40),
`transitMaxMiles` (15, mock only). `staleHours` (24) is from feature 002.

## Seed data (demo)

Existing verified pharmacies from 001 and 002 stay (`verified.staff`: accessible, fresh; `verified2.staff`: not accessible, 30 hours stale, with a feed).
New: `verified3.staff` (accessibility never reviewed, so no flag; fresh) and `verified4.staff` (reviewed "yes", a change to "no" awaiting review; farther away).
Each new pharmacy lists several common medicines including at least one at stock 0 (never shown). The Geocoding mock gains
consumer origins (three inside the city, one far outside) and the two new pharmacy addresses. The 300-pharmacy data set is generated inside the performance test, not seeded.
