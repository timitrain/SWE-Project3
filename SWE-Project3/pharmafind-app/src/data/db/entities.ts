/**
 * Entity types for the in-memory database mock (plan T020). Field rules are defined in
 * specs/001-pharmacy-account-verification/data-model.md and enforced where noted there:
 * data-model.md Account.email, Account.passwordHash, Account.role, Account.confirmedAt,
 * Account.expiresAt, Account.sessionVersion, Account.failedLoginCount, Account.lockedUntil,
 * Account.pharmacyId, SecurityCode.purpose, SecurityCode.codeHash, SecurityCode.expiresAt,
 * SecurityCode.usedAt, SecurityCode.invalidatedAt, SecurityCode.failedAttempts,
 * Pharmacy.ownerAccountId, Pharmacy.name, Pharmacy.phone, Pharmacy.contactEmail, Pharmacy.address,
 * Pharmacy.licenseNumber, Pharmacy.location, Pharmacy.locationStatus, Pharmacy.locationRetryAt,
 * Pharmacy.accessibilityClaimed, Pharmacy.accessibilityReviewed, Pharmacy.accessibilityPendingReview,
 * Pharmacy.verificationStatus, Pharmacy.latestRejectionReason, Pharmacy.verifiedAt, Pharmacy.version,
 * VerificationRequest.kind, .status, .submission, .currentReviewedAccessibility,
 * .requestedAccessibility, .documentId, .registryResult, .decidedBy, .decidedAt, .reason,
 * .overrideReason, .revokedBy, .revokedAt, .revokeReason, .version, LicenseDocument.fileName,
 * .mimeType, .sizeBytes, .storagePath, .sha256, Notification.type, .status, .retryCount,
 * .nextAttemptAt, .relatedRequestId, .relatedCodeId, ScheduledJob.type, .status and AuditEntry.
 */

export type Role = 'staff' | 'admin';

export interface Account {
  id: string;
  email: string; // lower-cased, unique
  passwordHash: string;
  role: Role;
  confirmedAt: Date | null;
  expiresAt: Date | null; // creation + 24 hours while unconfirmed
  sessionVersion: number;
  failedLoginCount: number;
  lockedUntil: Date | null;
  pharmacyId: string | null;
  createdAt: Date;
}

export type CodePurpose = 'confirm_email' | 'reset_password';

export interface SecurityCode {
  id: string;
  accountId: string;
  purpose: CodePurpose;
  codeHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  invalidatedAt: Date | null;
  failedAttempts: number;
  createdAt: Date;
}

export type Accessibility = 'yes' | 'no' | 'unknown';

export interface Address {
  line1: string;
  city: string;
  state: string;
  postalCode: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export type LocationStatus = 'confirmed' | 'not_yet_confirmed' | 'no_match';
export type VerificationStatus = 'pending' | 'verified' | 'rejected';

export interface Pharmacy {
  id: string;
  ownerAccountId: string;
  name: string;
  phone: string;
  contactEmail: string | null;
  address: Address;
  licenseNumber: string;
  location: GeoPoint | null;
  locationStatus: LocationStatus;
  locationRetryAt: Date | null;
  accessibilityClaimed: Accessibility;
  accessibilityReviewed: Accessibility | null;
  accessibilityPendingReview: Accessibility | null;
  verificationStatus: VerificationStatus;
  latestRejectionReason: string | null;
  verifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  version: number;
}

export type RequestKind = 'registration' | 'resubmission' | 'profile_change' | 'accessibility_change';
export type RequestStatus = 'pending' | 'approved' | 'rejected';
export type RegistryResult = 'found' | 'not_found' | 'unavailable';

export interface RequestSubmission {
  name: string;
  phone: string;
  contactEmail: string | null;
  address: Address;
  licenseNumber: string;
  accessibility: Accessibility;
}

export interface VerificationRequest {
  id: string;
  pharmacyId: string;
  kind: RequestKind;
  status: RequestStatus;
  submittedAt: Date;
  submission: RequestSubmission;
  currentReviewedAccessibility: Accessibility | null;
  requestedAccessibility: Accessibility | null;
  documentId: string | null;
  registryResult: RegistryResult | null;
  decidedBy: string | null;
  decidedAt: Date | null;
  reason: string | null;
  overrideReason: string | null;
  revokedBy: string | null;
  revokedAt: Date | null;
  revokeReason: string | null;
  version: number;
}

export type DocumentMime = 'application/pdf' | 'image/jpeg' | 'image/png';

export interface LicenseDocument {
  id: string;
  requestId: string;
  pharmacyId: string;
  fileName: string;
  mimeType: DocumentMime;
  sizeBytes: number;
  storagePath: string;
  sha256: string;
  uploadedAt: Date;
}

export type NotificationType = 'security_code' | 'rejection' | 'revocation' | 'accessibility_rejection' | 'stale_alert';
export type NotificationStatus = 'pending' | 'sent' | 'failed' | 'cancelled';

export interface Notification {
  id: string;
  recipientAccountId: string;
  type: NotificationType;
  subject: string;
  body: string;
  status: NotificationStatus;
  retryCount: number;
  nextAttemptAt: Date | null;
  relatedRequestId: string | null;
  relatedCodeId: string | null;
  /** Set for `stale_alert` notifications (feature 002). */
  relatedAlertId: string | null;
  createdAt: Date;
  sentAt: Date | null;
}

export type JobType =
  | 'purge_unconfirmed_accounts'
  | 'retry_geocoding'
  | 'retry_emails'
  | 'refresh_catalog'
  | 'pull_feeds'
  | 'check_stale_data';
export type JobStatus = 'idle' | 'running' | 'failed';

export interface ScheduledJob {
  id: string;
  type: JobType;
  intervalMinutes: number;
  nextRunAt: Date;
  lastRunAt: Date | null;
  status: JobStatus;
  lastError: string | null;
}

export interface AuditEntry {
  id: string;
  at: Date;
  actor: string; // admin:<id> | system:<job>
  action: string;
  targetType: string;
  targetId: string;
  detail: string | null;
}

// ---------- feature 002: pharmacy data management (specs/002-pharmacy-data-management/data-model.md) ----------

export type CatalogStatus = 'active' | 'discontinued';

/** One exact presentation in the Pharmafind catalog, written only by the nightly refresh and the seed. */
export interface CatalogProduct {
  catalogId: string;
  brandName: string;
  genericName: string;
  dosageForm: string;
  strength: string;
  packSize: string;
  prescriptionOnly: boolean;
  generalInfo: string;
  status: CatalogStatus;
  refreshedAt: Date;
}

export type RefreshFailureKind = 'unavailable' | 'invalid_data';

export interface CatalogRefresh {
  id: string;
  startedAt: Date;
  finishedAt: Date;
  outcome: 'succeeded' | 'failed';
  added: number;
  updated: number;
  discontinued: number;
  failureKind: RefreshFailureKind | null;
}

export interface Listing {
  id: string;
  pharmacyId: string;
  catalogId: string;
  stock: number;
  /** Exact price in US cents (no floating point). */
  priceCents: number;
  /** A record of the last change only; never used for freshness. */
  updatedAt: Date;
}

export type ImportSource = 'csv' | 'feed';
export type ImportStatus = 'finished' | 'failed';
export type ImportOutcome = 'rejected_entirely' | 'accepted_with_rejections' | 'accepted_fully';
export type RejectionCode =
  | 'file_unreadable'
  | 'file_type'
  | 'file_too_large'
  | 'file_empty'
  | 'header_invalid'
  | 'too_many_rows'
  | 'pharmacy_mismatch'
  | 'column_count'
  | 'missing_field'
  | 'bad_price'
  | 'bad_stock'
  | 'bad_catalog_id'
  | 'unknown_product'
  | 'discontinued_product'
  | 'duplicate_in_file'
  | 'feed_unavailable'
  | 'feed_refused';

export interface RowRejection {
  /** 1 is the first data row; 0 for a whole-file reason. */
  row: number;
  field: string;
  reason: string;
  code: RejectionCode;
}

export interface Import {
  id: string;
  pharmacyId: string;
  source: ImportSource;
  startedAt: Date;
  finishedAt: Date;
  status: ImportStatus;
  outcome: ImportOutcome | null;
  fileName: string | null;
  sizeBytes: number;
  totalRows: number;
  rowsAccepted: number;
  rowsRejected: number;
  rejections: RowRejection[];
  countsAsUpdate: boolean;
  /** Plain-language note, for example why the file was rejected or that a failed import changed nothing. */
  message: string | null;
  createdAt: Date;
}

export type SyncSource = 'manual' | 'csv' | 'feed';

export interface SyncRecord {
  id: string;
  pharmacyId: string;
  source: SyncSource;
  at: Date;
  counts: boolean;
  importId: string | null;
}

export type FeedTestOutcome = 'passed' | 'refused' | 'unavailable';
export type FeedPullOutcome = 'succeeded' | 'failed' | 'non_conforming';

export interface FeedSettings {
  pharmacyId: string;
  address: string;
  intervalMinutes: number;
  credentialCipher: string | null;
  credentialLast4: string | null;
  enabled: boolean;
  lastTest: { at: Date; outcome: FeedTestOutcome } | null;
  lastPull: { at: Date; outcome: FeedPullOutcome; importId: string | null } | null;
  nextPullAt: Date | null;
  updatedAt: Date;
}

export type StaleAlertStatus = 'pending' | 'sent' | 'cancelled';

export interface StaleAlert {
  id: string;
  pharmacyId: string;
  /** ISO instant of the reference time of the stale period. */
  periodKey: string;
  status: StaleAlertStatus;
  attempts: number;
  notificationId: string | null;
  createdAt: Date;
  sentAt: Date | null;
}
