# Adapter and Repository Ports (L3 to L4 contract)

Extends the ports of [001](../../001-pharmacy-account-verification/contracts/adapter-ports.md) and
[002](../../002-pharmacy-data-management/contracts/adapter-ports.md). `AdapterResult<T>` (`ok` | `no_match` |
`unavailable`), `callAdapter` timeouts (default 3 s), `FaultInjector`, `Clock` and the Geocoding port are reused
unchanged. Ports live in `pharmafind-app/src/data/**/port.ts` or `ports.ts` and ship with a mock chosen by `ADAPTER_MODE`.

## DirectionsAdapter (new; used only when the visitor asks for directions)

```ts
type TravelMode = 'driving' | 'walking' | 'transit';
type RouteOrigin = { kind: 'coords'; lat: number; lng: number } | { kind: 'text'; text: string };
interface RouteRequest {
  origin: RouteOrigin;
  destination: { lat: number; lng: number; label: string };   // the verified pharmacy, looked up server-side
  mode: TravelMode;
}
interface DirectionsAdapter {
  getRoute(r: RouteRequest): Promise<AdapterResult<{ url: string; mode: TravelMode }>>;
  // ok => a map link to open in the visitor's own maps app (no SDK, no embedded map)
  // no_match => no route for this mode (for example no transit option)
  // unavailable => the service could not answer
}
```

Mock: builds the public map-link form `https://www.google.com/maps/dir/?api=1&origin=…&destination=…&travelmode=…` with the
platform `URL` class. Driving and walking always give a link; **transit gives `no_match` when the straight-line distance between a
coordinate origin and the destination is more than 15 miles** (configuration `transitMaxMiles`); fault modes `none`, `unavailable`,
`slow` (adapter name `directions`, added to `AdapterName` and the demo fault controls). Degraded behaviour: `unavailable` → the
visitor is told directions are unavailable right now and the pharmacy address is shown; `no_match` → told that mode is not
available for this trip, can pick another mode, address still shown (FR-027, FR-028). Search, results, compare and details are never affected.
The origin reaches this adapter only from a directions request (FR-010).

## GeocodingAdapter (reused)

Used by search only when the origin is a typed address. The mock gains consumer test addresses (three inside the demo city, one far
outside) and the addresses of the two new seeded pharmacies. Outcomes and their consumer messages are in research R-06.

## PublicDirectory (extended, read-only, public fields only)

```ts
interface PublicListingRow {            // see data-model.md: no private fields exist on this type
  pharmacyId: string; name: string; address: Address; phone: string; contactEmail: string | null;
  location: GeoPoint; accessibilityReviewed: Accessibility | null;
  lastCountingSyncAt: Date | null; firstVerifiedAt: Date | null;
  catalogId: string; stock: number; priceCents: number;
}
interface PublicPharmacyDetailsRow { /* the pharmacy fields of PublicListingRow, no listing fields */ }
interface PublicDirectory {
  listVerified(): Promise<PublicPharmacyRow[]>;                       // 001 (kept; no longer used by a route)
  listingsFor(catalogIds: string[]): Promise<PublicListingRow[]>;      // verified pharmacies, stock > 0, valid price and location only
  pharmacy(id: string): Promise<PublicPharmacyDetailsRow | null>;            // verified only; null otherwise
}
```

`VisibilityService` (L3, 001) exposes `listingsFor` and `pharmacy` and is the only caller, so verified-only gating stays in one place.
These methods take no scope and no actor because they can return only public data of verified pharmacies; they are not `UnscopedAccess`.

## CatalogRepository (one method added)

```ts
matchByNamePrefix(term: string): Promise<CatalogProduct[]>;
// active products whose brand name OR generic name starts with `term`, case-insensitively; each product once
```

The staff catalog search (002, substring, includes discontinued) is unchanged.

## L3 services (called by the public routes)

| Service | Method | Does |
|---|---|---|
| `SearchService` | `search(request)` | Validate term and origin, match products, resolve origin (geocode only for a typed address), read verified in-stock listings, build lines, filter, rank, page |
| `CompareService` | `compare(request)` | Enforce two to four, same generic name, available; return side-by-side items |
| `DetailsService` | `details(pharmacyId, request)` | One verified pharmacy with every matching in-stock presentation |
| `DirectionsService` | `directions(request)` | Look up the verified pharmacy, call the adapter with a timeout, map outcomes |

Each is a pure function of the request, the repositories, the adapters and the `Clock`; none keeps state between calls.
