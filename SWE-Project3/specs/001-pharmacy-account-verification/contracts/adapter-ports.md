# Adapter and Storage Ports (L3 to L4 contract)

These interfaces are owned by Pharmafind and live in `pharmafind-app/src/data/**/port.ts`. L3 depends
only on them (constitution Principle III). Every port ships with a mock, chosen by configuration, and
every call is wrapped with a bounded timeout. The ports expose Pharmafind's own typed results: no
vendor-shaped or "raw" types, and no translation layer (research R-14).

## Shared result type

```ts
type AdapterResult<T> =
  | { kind: 'ok'; value: T }
  | { kind: 'no_match' }                         // a negative answer: the system answered "no"
  | { kind: 'unavailable'; reason: 'timeout' | 'failure' }; // the system could not answer
```

`unavailable` must never be shown to a user as an error in their input (Principle IV).

## EmailAdapter (used by Notifications)

```ts
interface EmailAdapter {
  sendEmail(message: { to: string; subject: string; body: string; kind: NotificationType }):
    Promise<AdapterResult<{ messageId: string }>>;   // never 'no_match'
}
```

Mock: appends to an in-memory outbox; supports fault modes `none`, `unavailable`, `slow`.
Degraded behaviour: any mail failing → the notification stays pending and is retried about every 5
minutes (constitution Principle IV). Security-code mail is retried only while its code is valid and
not replaced, and the user is also told at once that it could not be sent and may request another
code (FR-028); rejection and revocation mail is retried until delivered (FR-020a).

## LicenseCheckAdapter (used by Pharmacy Account Management and Verification)

```ts
interface LicenseCheckAdapter {
  checkLicense(licenseNumber: string): Promise<AdapterResult<{ registered: true }>>;
  // ok => found; no_match => not found; unavailable => registry could not answer
}
```

Mock: a seeded registry of license numbers. Degraded behaviour: `unavailable` is shown to the
administrator as "registry result unavailable"; manual decision allowed with an override reason
(FR-016, FR-017b).

## GeocodingAdapter (used here to locate a pharmacy's address; by Search in feature 003)

```ts
interface GeocodingAdapter {
  geocode(address: { line1: string; city: string; state: string; postalCode: string }):
    Promise<AdapterResult<{ lat: number; lng: number }>>;
}
```

Mock: a seeded address table for one fictional city. Degraded behaviour: `no_match` refuses the
registration with a request to correct the address (FR-011a); `unavailable` saves the pharmacy as
pending with location "not yet confirmed" and the retry job tries again (FR-011a, FR-011b); approval is
blocked until the location is confirmed (FR-017).

## Not used by this feature

Drug Reference, POS feed connector and Directions ports, with their mocks, are delivered by
features 002 and 003.

## Repository ports (data/db)

Scoped, relational-shaped interfaces; none is exported outside `data/db` and `composition`:

- `AccountRepository`, `SecurityCodeRepository`: used by `interface/access` (the one permitted L2 to L4 data path).
- `PharmacyScopedAccess(scope: PharmacyScope)`: read and write only the scope's pharmacy, its requests, documents and notifications; no pharmacy ID parameters.
- `UnscopedAccess(actor)`: admin and system jobs only; each call writes an `AuditEntry`.
- `NotificationOutbox`, `JobTable`, `AuditLog`.
- `decide(requestId, expectedVersion, outcome)`: atomic compare-and-set; returns `conflict` when already decided (research R-12).

## FileStorage port (data/storage)

```ts
interface FileStorage {
  store(bytes: Uint8Array, meta: { mimeType: string }): Promise<{ storagePath: string }>;
  retrieve(storagePath: string): Promise<Uint8Array | null>;
  remove(storagePath: string): Promise<void>;
}
```

Mock: in-memory map with a total size cap. Reached only by L3 (License Document handling).

## Cross-cutting ports (shared)

`Clock` (`now()`, demo-advanceable), `RateLimiter`, `IdGenerator`, `Logger` (with redaction).
