import type { Accessibility, Address, Pharmacy, VerificationRequest } from '@/data/db/entities';
import type { GeocodingAdapter } from '@/data/adapters/geocoding/port';
import type { PharmacyChange, PharmacyScope, PharmacyScopedAccess } from '@/data/db/ports';
import { addMinutes, type Clock } from '@/shared/clock';
import type { AppConfig } from '@/shared/config';
import { AppError, conflict, notFound, validationError } from '@/shared/errors';
import type { IdGenerator } from '@/shared/ids';
import type { Logger } from '@/shared/logger';
import { callAdapter } from '@/shared/timeout';
import type { DocumentService, PreparedDocument } from './document-service';
import { toOwnView, type OwnPharmacyView } from './own-view';
import { ADDRESS_NOT_FOUND, type RegistrationInput } from './registration-service';

/**
 * Staff edits after registration (plan T105, FR-011b, FR-021, FR-021a, FR-021b, FR-022):
 *  - verified pharmacy, contact details changed: warn, then back to "pending" with a `profile_change` request;
 *  - verified pharmacy, only the accessibility answer changed: stays verified, an `accessibility_change`
 *    request is created (a newer answer replaces a still-pending one) and consumers keep the last reviewed value;
 *  - verified pharmacy, name, address or license number: refused;
 *  - pending pharmacy with an unconfirmed location: only the address can be corrected, in place;
 *  - rejected pharmacy: resubmission with a new request.
 * Uses data-model.md Pharmacy.name, Pharmacy.address, Pharmacy.licenseNumber, Pharmacy.phone,
 * Pharmacy.contactEmail, Pharmacy.accessibilityClaimed, Pharmacy.accessibilityPendingReview,
 * Pharmacy.verificationStatus, VerificationRequest.kind, VerificationRequest.currentReviewedAccessibility
 * and VerificationRequest.requestedAccessibility.
 */
export interface ProfileEditInput {
  phone?: string | undefined;
  contactEmail?: string | null | undefined;
  accessibility?: Accessibility | undefined;
  address?: Address | undefined;
  confirmWillHide?: boolean | undefined;
}

export interface ProfileDeps {
  scoped: PharmacyScopedAccess;
  geocoder: GeocodingAdapter;
  documents: DocumentService;
  clock: Clock;
  ids: IdGenerator;
  config: AppConfig;
  logger: Logger;
}

export const WARNING_MESSAGE =
  'Changing contact details sends your pharmacy back to pending review and hides it from consumers until an administrator approves it. Confirm to continue.';


export class ProfileService {
  constructor(private readonly d: ProfileDeps) {}

  async editProfile(scope: PharmacyScope, input: ProfileEditInput): Promise<OwnPharmacyView> {
    const pharmacy = await this.d.scoped.getPharmacy(scope);
    if (!pharmacy) throw notFound();
    const requests = await this.d.scoped.listRequests(scope);

    const addressOnly = input.address !== undefined && input.phone === undefined && input.contactEmail === undefined && input.accessibility === undefined;
    if (pharmacy.verificationStatus === 'pending' && (pharmacy.locationStatus === 'not_yet_confirmed' || pharmacy.locationStatus === 'no_match')) {
      if (!addressOnly) throw validationError('Only the address can be corrected while the pharmacy is waiting for review.', { _: 'Only the address can be corrected now.' });
      await this.correctAddress(scope, pharmacy, requests, input.address as Address);
    } else if (pharmacy.verificationStatus === 'verified') {
      if (input.address !== undefined) throw validationError('The address cannot be changed while the pharmacy is verified.', { address: 'The address cannot be changed while the pharmacy is verified.' });
      await this.editVerified(scope, pharmacy, requests, input);
    } else {
      throw conflict(
        pharmacy.verificationStatus === 'rejected'
          ? 'A rejected pharmacy is changed by resubmitting it.'
          : 'This pharmacy is waiting for review and cannot be edited now.',
      );
    }
    return this.view(scope);
  }

  async resubmit(scope: PharmacyScope, input: RegistrationInput, document: PreparedDocument): Promise<OwnPharmacyView> {
    const pharmacy = await this.d.scoped.getPharmacy(scope);
    if (!pharmacy) throw notFound();
    if (pharmacy.verificationStatus !== 'rejected') throw conflict('Only a rejected pharmacy can be resubmitted.');
    const now = this.d.clock.now();
    const geo = await callAdapter('geocoding', 'geocode', () => this.d.geocoder.geocode(input.address), this.d.config.adapterTimeoutMs, this.d.logger);
    if (geo.kind === 'no_match') throw validationError('The address could not be found.', { address: ADDRESS_NOT_FOUND });

    const requestId = this.d.ids.next('req');
    const stored = await this.d.documents.persist(document, { requestId, pharmacyId: pharmacy.id });
    try {
      const request: VerificationRequest = {
        ...this.blankRequest(requestId, pharmacy.id, 'resubmission', now),
        submission: {
          name: input.name,
          phone: input.phone,
          contactEmail: input.contactEmail ?? null,
          address: input.address,
          licenseNumber: input.licenseNumber,
          accessibility: input.accessibility,
        },
        documentId: stored.id,
      };
      await this.d.scoped.submitChange(scope, {
        expectedVersion: pharmacy.version,
        patch: {
          name: input.name,
          phone: input.phone,
          contactEmail: input.contactEmail ?? null,
          address: input.address,
          licenseNumber: input.licenseNumber,
          accessibilityClaimed: input.accessibility,
          accessibilityPendingReview: null,
          location: geo.kind === 'ok' ? geo.value : null,
          locationStatus: geo.kind === 'ok' ? 'confirmed' : 'not_yet_confirmed',
          locationRetryAt: geo.kind === 'ok' ? null : addMinutes(now, this.d.config.geocodeRetryMinutes),
          verificationStatus: 'pending',
          latestRejectionReason: null,
          updatedAt: now,
        },
        newRequest: request,
        newDocument: stored,
      });
    } catch (e) {
      await this.d.documents.remove(stored.storagePath).catch(() => undefined);
      throw e;
    }
    return this.view(scope);
  }

  // ---------- internals ----------

  private async view(scope: PharmacyScope): Promise<OwnPharmacyView> {
    const pharmacy = await this.d.scoped.getPharmacy(scope);
    if (!pharmacy) throw notFound();
    return toOwnView(pharmacy, await this.d.scoped.listRequests(scope));
  }

  private blankRequest(id: string, pharmacyId: string, kind: VerificationRequest['kind'], now: Date): VerificationRequest {
    return {
      id,
      pharmacyId,
      kind,
      status: 'pending',
      submittedAt: now,
      submission: { name: '', phone: '', contactEmail: null, address: { line1: '', city: '', state: '', postalCode: '' }, licenseNumber: '', accessibility: 'unknown' },
      currentReviewedAccessibility: null,
      requestedAccessibility: null,
      documentId: null,
      registryResult: null,
      decidedBy: null,
      decidedAt: null,
      reason: null,
      overrideReason: null,
      revokedBy: null,
      revokedAt: null,
      revokeReason: null,
      version: 1,
    };
  }

  /** FR-011b: correct the address on the open request and locate it again. */
  private async correctAddress(scope: PharmacyScope, pharmacy: Pharmacy, requests: VerificationRequest[], address: Address): Promise<void> {
    const now = this.d.clock.now();
    const open = requests.find((r) => r.status === 'pending' && r.kind !== 'accessibility_change');
    if (!open) throw conflict('There is no open request to correct.');
    const geo = await callAdapter('geocoding', 'geocode', () => this.d.geocoder.geocode(address), this.d.config.adapterTimeoutMs, this.d.logger);
    if (geo.kind === 'no_match') throw validationError('The address could not be found.', { address: ADDRESS_NOT_FOUND });
    const change: PharmacyChange = {
      expectedVersion: pharmacy.version,
      patch: {
        address,
        location: geo.kind === 'ok' ? geo.value : null,
        locationStatus: geo.kind === 'ok' ? 'confirmed' : 'not_yet_confirmed',
        locationRetryAt: geo.kind === 'ok' ? null : addMinutes(now, this.d.config.geocodeRetryMinutes),
        updatedAt: now,
      },
      updateRequest: { id: open.id, patch: { submission: { ...open.submission, address }, registryResult: null } },
    };
    await this.d.scoped.submitChange(scope, change);
  }

  private async editVerified(scope: PharmacyScope, pharmacy: Pharmacy, requests: VerificationRequest[], input: ProfileEditInput): Promise<void> {
    const now = this.d.clock.now();
    const phoneChanged = input.phone !== undefined && input.phone !== pharmacy.phone;
    const emailChanged = input.contactEmail !== undefined && (input.contactEmail ?? null) !== pharmacy.contactEmail;
    const contactChanged = phoneChanged || emailChanged;
    const pendingAccessibility = requests.find((r) => r.status === 'pending' && r.kind === 'accessibility_change');

    if (contactChanged) {
      if (!input.confirmWillHide) {
        throw new AppError('conflict', WARNING_MESSAGE, { fields: { confirmWillHide: WARNING_MESSAGE } });
      }
      const newPhone = input.phone ?? pharmacy.phone;
      const newEmail = input.contactEmail !== undefined ? (input.contactEmail ?? null) : pharmacy.contactEmail;
      const claimed = input.accessibility ?? pharmacy.accessibilityClaimed;
      const requestId = this.d.ids.next('req');
      const request: VerificationRequest = {
        ...this.blankRequest(requestId, pharmacy.id, 'profile_change', now),
        submission: { name: pharmacy.name, phone: newPhone, contactEmail: newEmail, address: pharmacy.address, licenseNumber: pharmacy.licenseNumber, accessibility: claimed },
      };
      await this.d.scoped.submitChange(scope, {
        expectedVersion: pharmacy.version,
        patch: {
          phone: newPhone,
          contactEmail: newEmail,
          accessibilityClaimed: claimed,
          accessibilityPendingReview: null,
          verificationStatus: 'pending',
          updatedAt: now,
        },
        newRequest: request,
        // A pending accessibility request is folded into the new review.
        ...(pendingAccessibility
          ? { updateRequest: { id: pendingAccessibility.id, patch: { status: 'rejected' as const, decidedBy: 'system:superseded', decidedAt: now, reason: 'Replaced by a newer request.' } } }
          : {}),
      });
      return;
    }

    if (input.accessibility !== undefined) {
      const wanted = input.accessibility;
      const reviewed = pharmacy.accessibilityReviewed;
      if (wanted === reviewed && !pendingAccessibility) return; // nothing to review
      if (wanted === reviewed && pendingAccessibility) {
        // Back to the already reviewed value: withdraw the pending change.
        await this.d.scoped.submitChange(scope, {
          expectedVersion: pharmacy.version,
          patch: { accessibilityClaimed: reviewed ?? 'unknown', accessibilityPendingReview: null, updatedAt: now },
          updateRequest: { id: pendingAccessibility.id, patch: { status: 'rejected', decidedBy: 'system:withdrawn', decidedAt: now, reason: 'Withdrawn by the pharmacy.' } },
        });
        return;
      }
      if (pendingAccessibility) {
        await this.d.scoped.submitChange(scope, {
          expectedVersion: pharmacy.version,
          patch: { accessibilityClaimed: wanted, accessibilityPendingReview: wanted, updatedAt: now },
          updateRequest: {
            id: pendingAccessibility.id,
            patch: { requestedAccessibility: wanted, submittedAt: now, submission: { ...pendingAccessibility.submission, accessibility: wanted } },
          },
        });
        return;
      }
      const requestId = this.d.ids.next('req');
      const request: VerificationRequest = {
        ...this.blankRequest(requestId, pharmacy.id, 'accessibility_change', now),
        submission: { name: pharmacy.name, phone: pharmacy.phone, contactEmail: pharmacy.contactEmail, address: pharmacy.address, licenseNumber: pharmacy.licenseNumber, accessibility: wanted },
        currentReviewedAccessibility: reviewed,
        requestedAccessibility: wanted,
      };
      await this.d.scoped.submitChange(scope, {
        expectedVersion: pharmacy.version,
        patch: { accessibilityClaimed: wanted, accessibilityPendingReview: wanted, updatedAt: now },
        newRequest: request,
      });
    }
  }
}

