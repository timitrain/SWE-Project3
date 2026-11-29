import type { Accessibility, Account, Address, Pharmacy, VerificationRequest } from '@/data/db/entities';
import type { GeocodingAdapter } from '@/data/adapters/geocoding/port';
import type { PharmacyScopedAccess } from '@/data/db/ports';
import { addMinutes, type Clock } from '@/shared/clock';
import type { AppConfig } from '@/shared/config';
import { conflict, validationError } from '@/shared/errors';
import type { IdGenerator } from '@/shared/ids';
import type { Logger } from '@/shared/logger';
import { callAdapter } from '@/shared/timeout';
import type { DocumentService, PreparedDocument } from './document-service';

/**
 * Pharmacy registration (plan T074, FR-010 to FR-013, FR-011a). Creates the pharmacy, a `registration`
 * request and the stored document as one unit with rollback, and links the pharmacy to the account:
 * data-model.md Pharmacy.ownerAccountId, Pharmacy.name, Pharmacy.phone, Pharmacy.contactEmail,
 * Pharmacy.address, Pharmacy.licenseNumber, Pharmacy.location, Pharmacy.locationStatus,
 * Pharmacy.locationRetryAt, Pharmacy.accessibilityClaimed, Pharmacy.verificationStatus,
 * VerificationRequest.kind, VerificationRequest.status, VerificationRequest.submission,
 * VerificationRequest.documentId, Account.pharmacyId.
 * Task-specific: an address the service cannot match refuses the submission; an unavailable address
 * service saves the pharmacy as pending with location "not yet confirmed" and schedules the retry.
 */
export interface RegistrationInput {
  name: string;
  phone: string;
  contactEmail?: string | undefined;
  address: Address;
  licenseNumber: string;
  accessibility: Accessibility;
}

export interface RegistrationDeps {
  scoped: PharmacyScopedAccess;
  geocoder: GeocodingAdapter;
  documents: DocumentService;
  clock: Clock;
  ids: IdGenerator;
  config: AppConfig;
  logger: Logger;
}

export const ADDRESS_NOT_FOUND = 'We could not find that address. Check the street, city, state and postal code and try again.';

export class RegistrationService {
  constructor(private readonly d: RegistrationDeps) {}

  async register(account: Account, input: RegistrationInput, document: PreparedDocument): Promise<{ pharmacy: Pharmacy; request: VerificationRequest }> {
    if (account.pharmacyId) throw conflict('Your account already has a pharmacy.');
    const now = this.d.clock.now();

    const geo = await callAdapter('geocoding', 'geocode', () => this.d.geocoder.geocode(input.address), this.d.config.adapterTimeoutMs, this.d.logger);
    if (geo.kind === 'no_match') throw validationError('The address could not be found.', { address: ADDRESS_NOT_FOUND });

    const pharmacyId = this.d.ids.next('ph');
    const requestId = this.d.ids.next('req');
    const stored = await this.d.documents.persist(document, { requestId, pharmacyId });
    try {
      const pharmacy: Pharmacy = {
        id: pharmacyId,
        ownerAccountId: account.id,
        name: input.name,
        phone: input.phone,
        contactEmail: input.contactEmail ?? null,
        address: input.address,
        licenseNumber: input.licenseNumber,
        location: geo.kind === 'ok' ? geo.value : null,
        locationStatus: geo.kind === 'ok' ? 'confirmed' : 'not_yet_confirmed',
        locationRetryAt: geo.kind === 'ok' ? null : addMinutes(now, this.d.config.geocodeRetryMinutes),
        accessibilityClaimed: input.accessibility,
        accessibilityReviewed: null,
        accessibilityPendingReview: null,
        verificationStatus: 'pending',
        latestRejectionReason: null,
        verifiedAt: null,
        createdAt: now,
        updatedAt: now,
        version: 1,
      };
      const request: VerificationRequest = {
        id: requestId,
        pharmacyId,
        kind: 'registration',
        status: 'pending',
        submittedAt: now,
        submission: {
          name: input.name,
          phone: input.phone,
          contactEmail: input.contactEmail ?? null,
          address: input.address,
          licenseNumber: input.licenseNumber,
          accessibility: input.accessibility,
        },
        currentReviewedAccessibility: null,
        requestedAccessibility: null,
        documentId: stored.id,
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
      await this.d.scoped.registerPharmacy(account.id, { pharmacy, request, document: stored });
      return { pharmacy, request };
    } catch (e) {
      // FR-013: a failed registration leaves no stored document behind.
      await this.d.documents.remove(stored.storagePath).catch(() => undefined);
      throw e;
    }
  }
}
