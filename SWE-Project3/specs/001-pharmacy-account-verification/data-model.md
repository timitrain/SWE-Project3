# Data Model: Pharmacy Accounts, Registration and Verification

Layer ownership follows the baseline class diagram: Account and SecurityCode are L2 entities,
everything else is L3, persisted through L4 repository ports. Storage is an in-memory mock (research
R-02) shaped like relational tables so a real database can replace it. Times are UTC instants from the
shared `Clock`. IDs are opaque random strings.

## Entities

### Account (L2)

| Field | Type | Rules |
|---|---|---|
| id | string | Primary key |
| email | string | Unique, compared case-insensitively, valid email format, at most 254 characters |
| passwordHash | string | scrypt hash with salt and parameters; never returned, shown or logged |
| role | `staff` \| `admin` | Admins are created only by the seed (FR-008) |
| confirmedAt | instant \| null | Null until the email code is accepted; login refused while null |
| expiresAt | instant \| null | Set to creation time + 24 hours while unconfirmed; null once confirmed (FR-001a) |
| sessionVersion | integer | Incremented on password reset; sessions with an older value are rejected |
| failedLoginCount, lockedUntil | integer, instant \| null | Five consecutive failures lock for 15 minutes |
| pharmacyId | string \| null | Staff only; at most one pharmacy, unique (FR-010) |
| createdAt | instant | |

Password rule: at least 8 characters, including at least one uppercase letter, one number and one special character (a character that is not a letter or a number); at most 128 characters. Kept as a single shared validator used by
sign-up and password reset.

### SecurityCode (L2)

| Field | Type | Rules |
|---|---|---|
| id | string | |
| accountId | string | FK to Account |
| purpose | `confirm_email` \| `reset_password` | |
| codeHash | string | HMAC of the six-digit code; this record never holds the code. The only other copy is the body of the code email in the notification outbox, kept just until the email is sent or the code is used, expires or is replaced, then cleared |
| expiresAt | instant | Creation + 15 minutes |
| usedAt, invalidatedAt | instant \| null | Single use; a newer code for the same account and purpose sets `invalidatedAt` on the older ones |
| failedAttempts | integer | Five wrong guesses burn the code |

### Pharmacy (L3)

| Field | Type | Rules |
|---|---|---|
| id | string | |
| ownerAccountId | string | FK to Account, unique (one staff account per pharmacy, one pharmacy per account) |
| name | string | Required, 2 to 120 characters; not editable while verified |
| phone | string | Required contact detail, validated format |
| contactEmail | string \| null | Optional public contact email |
| address | object | `line1`, `city`, `state`, `postalCode` (all required); not editable while verified; correctable in place while the pharmacy is pending and `locationStatus` is `not_yet_confirmed` or `no_match` (FR-011b), which resets `locationStatus` and updates the open request's `submission` |
| licenseNumber | string | Required, format-validated; not editable while verified |
| location | `{lat, lng}` \| null | Null until geocoded |
| locationStatus | `confirmed` \| `not_yet_confirmed` \| `no_match` | `not_yet_confirmed` when the address service was unavailable (FR-011a, FR-011b) |
| locationRetryAt | instant \| null | Next automatic geocoding attempt |
| accessibilityClaimed | `yes` \| `no` \| `unknown` | The answer staff entered; default `unknown` |
| accessibilityReviewed | `yes` \| `no` \| `unknown` \| null | The value an administrator approved; the only value consumers read (FR-023a); null until first approval |
| accessibilityPendingReview | `yes` \| `no` \| `unknown` \| null | Set while an accessibility-only change awaits review (FR-021b) |
| verificationStatus | `pending` \| `verified` \| `rejected` | See transitions below |
| latestRejectionReason | string \| null | Shown to staff when rejected |
| verifiedAt | instant \| null | |
| createdAt, updatedAt | instant | |
| version | integer | Compare-and-set for concurrent changes (R-12) |

### VerificationRequest (L3)

| Field | Type | Rules |
|---|---|---|
| id | string | |
| pharmacyId | string | FK to Pharmacy |
| kind | `registration` \| `resubmission` \| `profile_change` \| `accessibility_change` | `profile_change` is a contact-details edit on a verified pharmacy; `accessibility_change` is an accessibility-only edit |
| status | `pending` \| `approved` \| `rejected` | |
| submittedAt | instant | |
| submission | object | Snapshot of name, phone, address, license number and accessibility answer at submission, so history is reviewable (FR-022) |
| currentReviewedAccessibility, requestedAccessibility | value \| null | Filled for `accessibility_change` |
| documentId | string \| null | Required for `registration` and `resubmission` |
| registryResult | `found` \| `not_found` \| `unavailable` \| null | Obtained when an administrator opens the request (FR-016) |
| decidedBy, decidedAt | account id, instant \| null | |
| reason | string \| null | Mandatory for any rejection |
| overrideReason | string \| null | Mandatory to approve a `registration` or `resubmission` when the registry result is `not_found` or `unavailable` (FR-017b) |
| revokedBy, revokedAt, revokeReason | account id, instant, string \| null | Set on the request that verified the pharmacy (FR-017a) |
| version | integer | Compare-and-set; a second decision gets a conflict (FR-018, FR-029) |

### LicenseDocument (L3, file in L4 storage)

| Field | Type | Rules |
|---|---|---|
| id | string | |
| requestId, pharmacyId | string | |
| fileName | string | Sanitized display name |
| mimeType | `application/pdf` \| `image/jpeg` \| `image/png` | Verified from file signature |
| sizeBytes | integer | At most 4 MB |
| storagePath | string | Opaque path in File Storage |
| sha256 | string | Integrity value |
| uploadedAt | instant | |

### Notification (L3, the outbox)

| Field | Type | Rules |
|---|---|---|
| id | string | |
| recipientAccountId | string | |
| type | `security_code` \| `rejection` \| `revocation` \| `accessibility_rejection` | No email on approval (FR-020a) |
| subject, body | string | Body never contains a password; codes appear only in `security_code` mail, and a `security_code` body is replaced by a placeholder once the email is sent or its code is used, expires or is replaced |
| status | `pending` \| `sent` \| `failed` | All types are queued and retried about every 5 minutes. A `security_code` notification stops being retried when its code expires or is replaced by a newer code; a failed first attempt is still shown to the user (FR-028), who can request another code |
| retryCount, nextAttemptAt | integer, instant \| null | Retry about every 5 minutes |
| relatedRequestId | string \| null | |
| relatedCodeId | string \| null | Set for `security_code` notifications; the retry job skips and clears the notification when that code is used, expired, invalidated or replaced |
| createdAt, sentAt | instant | |

### ScheduledJob (L3, the job table)

`id`, `type` (`purge_unconfirmed_accounts`, `retry_geocoding`, `retry_emails`), `intervalMinutes`,
`nextRunAt`, `lastRunAt`, `status` (`idle`, `running`, `failed`), `lastError`.

### AuditEntry (L3)

`id`, `at`, `actor` (`admin:<id>`, `system:<job>`), `action`, `targetType`, `targetId`, `detail`.
Written for every unscoped read or write of pharmacy-owned data and for every decision, revocation
and accessibility review.

### Stored file (L4)

Opaque `storagePath` to bytes in the mock File Storage. Reachable only through the `FileStorage` port.

## Relationships

- Account 1 — 0..1 Pharmacy (staff owns at most one; spec Baseline Deviation: one staff per pharmacy)
- Pharmacy 1 — 1..* VerificationRequest (history kept)
- VerificationRequest 1 — 0..1 LicenseDocument (registration and resubmission kinds)
- Account 1 — * SecurityCode; Account 1 — * Notification
- Admin Account 0..1 — * VerificationRequest (decider)

## State transitions

Pharmacy `verificationStatus`:

```text
(none) --register--------------------------> pending
pending --admin approve (registry rules)----> verified
pending --admin reject (reason)-------------> rejected
verified --admin revoke (reason)------------> rejected
verified --staff edits contact details------> pending   (new profile_change request, after warning)
rejected --staff resubmits------------------> pending   (new resubmission request)
```

An accessibility-only edit on a verified pharmacy does not change `verificationStatus`: it creates an
`accessibility_change` request; approval copies `requested` into `accessibilityReviewed`; rejection
leaves `accessibilityReviewed` as it was and records a reason. Approving any registration, resubmission
or profile change sets `accessibilityReviewed = accessibilityClaimed`.

Account: `unconfirmed` (expires at +24 hours) → `confirmed`. An unconfirmed account is deleted by the
purge job or replaced by a new sign-up with the same email.

Notification: `pending` → `sent`, or `pending` → `failed` → retried → `sent`.

## Validation rules (from the spec)

- Registration needs name, phone, full address, license number and an accessibility value in `yes`,
  `no`, `unknown` (default `unknown`), plus one accepted document (FR-010, FR-011).
- Address must geocode: `no_match` refuses the submission; `unavailable` saves it as pending with
  `not_yet_confirmed` (FR-011a); approval is blocked while the location is not confirmed (FR-017).
- Rejection, revocation and accessibility-change rejection need a reason; approval over a `not_found`
  or `unavailable` registry result needs an override reason (FR-017b).
- Only a `rejected` pharmacy can be resubmitted; only a `verified` one can be revoked; only a `pending`
  request can be decided (FR-017a, FR-021, FR-018).
- Consumers read only verified pharmacies and only `accessibilityReviewed`; a null value shows no
  accessibility information (FR-023, FR-023a).

## Seed data (demo)

- Admin account(s) pre-created with a documented demo password.
- Staff accounts for demonstration: one with no pharmacy, one pending, one verified (with a reviewed
  accessibility value), one rejected (with a reason).
- A mock license registry list and a mock geocoding address table for one fictional city.
