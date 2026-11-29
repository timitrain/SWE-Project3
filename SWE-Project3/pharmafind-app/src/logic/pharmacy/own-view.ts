import type { Accessibility, Address, LocationStatus, Pharmacy, VerificationRequest, VerificationStatus } from '@/data/db/entities';

/**
 * The staff member's view of their own pharmacy (plan T075): status in words, live-to-consumers flag and
 * what actions are available. Maps data-model.md Pharmacy.verificationStatus, Pharmacy.latestRejectionReason,
 * Pharmacy.locationStatus, Pharmacy.accessibilityReviewed and Pharmacy.accessibilityPendingReview.
 */
export interface OwnPharmacyView {
  id: string;
  name: string;
  phone: string;
  contactEmail: string | null;
  address: Address;
  licenseNumber: string;
  locationStatus: LocationStatus;
  accessibilityClaimed: Accessibility;
  accessibilityReviewed: Accessibility | null;
  accessibilityChangeUnderReview: boolean;
  accessibilityPendingValue: Accessibility | null;
  verificationStatus: VerificationStatus;
  latestRejectionReason: string | null;
  liveToConsumers: boolean;
  documentId: string | null;
  canResubmit: boolean;
  canCorrectAddress: boolean;
  canEdit: boolean;
}

export function toOwnView(p: Pharmacy, requests: VerificationRequest[]): OwnPharmacyView {
  const latestWithDocument = [...requests].sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime()).find((r) => r.documentId);
  return {
    id: p.id,
    name: p.name,
    phone: p.phone,
    contactEmail: p.contactEmail,
    address: p.address,
    licenseNumber: p.licenseNumber,
    locationStatus: p.locationStatus,
    accessibilityClaimed: p.accessibilityClaimed,
    accessibilityReviewed: p.accessibilityReviewed,
    accessibilityChangeUnderReview: p.accessibilityPendingReview !== null,
    accessibilityPendingValue: p.accessibilityPendingReview,
    verificationStatus: p.verificationStatus,
    latestRejectionReason: p.verificationStatus === 'rejected' ? p.latestRejectionReason : null,
    liveToConsumers: p.verificationStatus === 'verified',
    documentId: latestWithDocument?.documentId ?? null,
    canResubmit: p.verificationStatus === 'rejected',
    canCorrectAddress: p.verificationStatus === 'pending' && (p.locationStatus === 'not_yet_confirmed' || p.locationStatus === 'no_match'),
    canEdit: p.verificationStatus === 'verified',
  };
}
