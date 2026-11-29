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

export type NotificationType = 'security_code' | 'rejection' | 'revocation' | 'accessibility_rejection';
export type NotificationStatus = 'pending' | 'sent' | 'failed';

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
  createdAt: Date;
  sentAt: Date | null;
}

export type JobType = 'purge_unconfirmed_accounts' | 'retry_geocoding' | 'retry_emails';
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
