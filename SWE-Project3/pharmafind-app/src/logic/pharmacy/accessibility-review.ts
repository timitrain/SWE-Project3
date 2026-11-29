import type { Accessibility, Pharmacy } from '@/data/db/entities';
import type { DecideInput } from '@/data/db/ports';

/**
 * Accessibility-value review (plan T106, FR-017c, FR-021b, FR-023a; constitution Principle VII).
 * Approving copies the requested value into the reviewed value (the only value consumers read);
 * rejecting keeps the last reviewed value. Uses data-model.md Pharmacy.accessibilityReviewed,
 * Pharmacy.accessibilityPendingReview, Pharmacy.accessibilityClaimed and VerificationRequest.reason.
 */
export function accessibilityApprovalPatch(requested: Accessibility, now: Date): NonNullable<DecideInput['pharmacyPatch']> {
  return {
    accessibilityReviewed: requested,
    accessibilityClaimed: requested,
    accessibilityPendingReview: null,
    updatedAt: now,
  };
}

/** After a rejection the staff claim goes back to the last reviewed value (or "unknown" if none). */
export function accessibilityRejectionPatch(pharmacy: Pick<Pharmacy, 'accessibilityReviewed'>, now: Date): NonNullable<DecideInput['pharmacyPatch']> {
  return {
    accessibilityClaimed: pharmacy.accessibilityReviewed ?? 'unknown',
    accessibilityPendingReview: null,
    updatedAt: now,
  };
}
