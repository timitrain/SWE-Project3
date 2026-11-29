import type { LicenseCheckAdapter } from '@/data/adapters/license-check/port';
import type {
  Accessibility,
  Address,
  LicenseDocument,
  LocationStatus,
  Pharmacy,
  RegistryResult,
  RequestKind,
  RequestStatus,
  RequestSubmission,
  VerificationRequest,
} from '@/data/db/entities';
import type { UnscopedAccess, UnscopedHandle } from '@/data/db/ports';
import type { Clock } from '@/shared/clock';
import type { AppConfig } from '@/shared/config';
import { conflict, notFound, validationError } from '@/shared/errors';
import type { Logger } from '@/shared/logger';
import { callAdapter } from '@/shared/timeout';
import type { NotificationService } from '../notifications/notification-service';
import { accessibilityApprovalPatch, accessibilityRejectionPatch } from './accessibility-review';
import type { DocumentService } from './document-service';

/**
 * Administrator review (plan T083, FR-015 to FR-019, FR-029). Opening a pending request runs the license
 * check through the adapter (unavailable never blocks the review); approval is blocked while the location
 * is not confirmed, and over a "not found" or "unavailable" registry result it needs an override reason
 * (A1 decision: registration, resubmission and profile_change requests are checked; accessibility_change
 * requests are not). Uses data-model.md VerificationRequest.registryResult, .status, .decidedBy,
 * .decidedAt, .reason, .overrideReason, .revokedBy, .revokedAt, .revokeReason, .version and
 * Pharmacy.verificationStatus, Pharmacy.latestRejectionReason, Pharmacy.verifiedAt,
 * Pharmacy.accessibilityReviewed, Pharmacy.version. Decisions are applied by one atomic compare-and-set.
 */
export interface RequestSummary {
  id: string;
  pharmacyId: string;
  pharmacyName: string;
  kind: RequestKind;
  status: RequestStatus;
  submittedAt: Date;
}

export interface RequestDetails extends RequestSummary {
  submission: RequestSubmission;
  currentReviewedAccessibility: Accessibility | null;
  requestedAccessibility: Accessibility | null;
  locationStatus: LocationStatus;
  pharmacyStatus: Pharmacy['verificationStatus'];
  registryResult: RegistryResult | null;
  documentAvailable: boolean;
  decidedAt: Date | null;
  reason: string | null;
  overrideReason: string | null;
  /** Why approving is currently impossible (null when it is possible). */
  approveBlockedReason: string | null;
  /** True when approving needs an override reason. */
  overrideRequired: boolean;
  /** Earlier requests for the same pharmacy, newest first (FR-022). */
  history: Array<{ id: string; kind: RequestKind; status: RequestStatus; submittedAt: Date; decidedAt: Date | null; reason: string | null }>;
}

export interface DecisionInput {
  decision: 'approve' | 'reject';
  reason?: string | undefined;
  overrideReason?: string | undefined;
}

export interface VerificationDeps {
  unscoped: UnscopedAccess;
  license: LicenseCheckAdapter;
  notifications: NotificationService;
  documents: DocumentService;
  clock: Clock;
  config: AppConfig;
  logger: Logger;
}

const REGISTRY_KINDS: RequestKind[] = ['registration', 'resubmission', 'profile_change'];
export const LOCATION_BLOCK = 'Approval is not possible while the pharmacy\'s location is not confirmed. You can still reject the request.';

export class VerificationService {
  constructor(private readonly d: VerificationDeps) {}

  private handle(adminId: string): UnscopedHandle {
    return this.d.unscoped.forActor(`admin:${adminId}`);
  }

  async list(adminId: string, filter: { status?: RequestStatus; kind?: RequestKind } = {}): Promise<RequestSummary[]> {
    const h = this.handle(adminId);
    const requests = await h.listRequests(filter);
    const names = new Map<string, string>();
    const out: RequestSummary[] = [];
    for (const r of requests) {
      let name = names.get(r.pharmacyId);
      if (name === undefined) {
        name = (await h.getPharmacy(r.pharmacyId))?.name ?? 'Unknown pharmacy';
        names.set(r.pharmacyId, name);
      }
      out.push({ id: r.id, pharmacyId: r.pharmacyId, pharmacyName: name, kind: r.kind, status: r.status, submittedAt: r.submittedAt });
    }
    return out;
  }

  /** Opens a request. For a pending request the license is checked now (FR-016). */
  async open(adminId: string, requestId: string): Promise<RequestDetails> {
    const h = this.handle(adminId);
    let request = await h.getRequest(requestId);
    if (!request) throw notFound();
    if (request.status === 'pending' && REGISTRY_KINDS.includes(request.kind)) {
      request = (await this.refreshRegistry(h, request)) ?? request;
    }
    return this.details(h, request);
  }

  async decide(adminId: string, requestId: string, input: DecisionInput): Promise<RequestDetails> {
    const h = this.handle(adminId);
    let request = await h.getRequest(requestId);
    if (!request) throw notFound();
    if (request.status !== 'pending') throw conflict(`This request was already decided (${request.status}).`);
    const pharmacy = await h.getPharmacy(request.pharmacyId);
    if (!pharmacy) throw notFound();
    const now = this.d.clock.now();
    const actor = `admin:${adminId}`;

    let requestPatch: Partial<VerificationRequest>;
    let pharmacyPatch: NonNullable<Parameters<UnscopedHandle['decide']>[0]['pharmacyPatch']>;
    let emailType: 'rejection' | 'accessibility_rejection' | null = null;

    if (input.decision === 'reject') {
      if (!input.reason) throw validationError('Give a reason for the rejection.', { reason: 'Give a reason for the rejection (at least 3 characters).' });
      requestPatch = { status: 'rejected', decidedBy: actor, decidedAt: now, reason: input.reason };
      if (request.kind === 'accessibility_change') {
        pharmacyPatch = accessibilityRejectionPatch(pharmacy, now);
        emailType = 'accessibility_rejection';
      } else {
        pharmacyPatch = { verificationStatus: 'rejected', latestRejectionReason: input.reason, accessibilityPendingReview: null, updatedAt: now };
        emailType = 'rejection';
      }
    } else if (request.kind === 'accessibility_change') {
      if (!request.requestedAccessibility) throw conflict('This accessibility request has no requested value.');
      requestPatch = { status: 'approved', decidedBy: actor, decidedAt: now };
      pharmacyPatch = accessibilityApprovalPatch(request.requestedAccessibility, now);
    } else {
      if (pharmacy.locationStatus !== 'confirmed') throw conflict(LOCATION_BLOCK);
      if (request.registryResult === null) request = (await this.refreshRegistry(h, request)) ?? request;
      const needsOverride = request.registryResult !== 'found';
      if (needsOverride && !input.overrideReason) {
        throw validationError('An override reason is needed to approve without a registry match.', {
          overrideReason: 'Give a reason for approving even though the registry did not confirm the license (at least 3 characters).',
        });
      }
      requestPatch = { status: 'approved', decidedBy: actor, decidedAt: now, overrideReason: needsOverride ? (input.overrideReason ?? null) : null };
      // Approving a registration also approves its accessibility answer (FR-017c).
      pharmacyPatch = {
        verificationStatus: 'verified',
        verifiedAt: now,
        latestRejectionReason: null,
        accessibilityReviewed: pharmacy.accessibilityClaimed,
        accessibilityPendingReview: null,
        updatedAt: now,
      };
    }

    const outcome = await h.decide({
      requestId,
      expectedRequestVersion: request.version,
      requestPatch,
      pharmacyPatch,
      auditAction: input.decision === 'approve' ? 'approve_request' : 'reject_request',
    });
    if (outcome.kind === 'conflict') {
      throw conflict(`This request was already decided${outcome.request ? ` (${outcome.request.status})` : ''}.`);
    }
    if (emailType && input.reason) {
      await this.d.notifications.queueDecisionEmail({
        accountId: outcome.pharmacy.ownerAccountId,
        type: emailType,
        pharmacyName: outcome.pharmacy.name,
        reason: input.reason,
        requestId,
      });
    }
    return this.details(h, outcome.request);
  }

  async revoke(adminId: string, pharmacyId: string, reason: string): Promise<RequestSummary> {
    const h = this.handle(adminId);
    const pharmacy = await h.getPharmacy(pharmacyId);
    if (!pharmacy) throw notFound();
    if (pharmacy.verificationStatus !== 'verified') throw conflict('Only a verified pharmacy can be revoked.');
    const history = await h.listRequestsForPharmacy(pharmacyId);
    const verifying = history.find((r) => r.status === 'approved' && REGISTRY_KINDS.includes(r.kind));
    if (!verifying) throw conflict('No approved request was found for this pharmacy.');
    const now = this.d.clock.now();
    const outcome = await h.revoke({
      pharmacyId,
      expectedPharmacyVersion: pharmacy.version,
      pharmacyPatch: { verificationStatus: 'rejected', latestRejectionReason: reason, accessibilityPendingReview: null, updatedAt: now },
      requestId: verifying.id,
      requestPatch: { revokedBy: `admin:${adminId}`, revokedAt: now, revokeReason: reason },
    });
    if (outcome.kind === 'conflict') throw conflict('The pharmacy was changed by someone else. Reload and try again.');
    await this.d.notifications.queueDecisionEmail({
      accountId: outcome.pharmacy.ownerAccountId,
      type: 'revocation',
      pharmacyName: outcome.pharmacy.name,
      reason,
      requestId: verifying.id,
    });
    return { id: outcome.request.id, pharmacyId, pharmacyName: outcome.pharmacy.name, kind: outcome.request.kind, status: outcome.request.status, submittedAt: outcome.request.submittedAt };
  }

  async getDocument(adminId: string, requestId: string): Promise<{ meta: LicenseDocument; bytes: Uint8Array }> {
    const h = this.handle(adminId);
    const meta = await h.getDocumentForRequest(requestId);
    if (!meta) throw notFound();
    const bytes = await this.d.documents.read(meta);
    if (!bytes) throw notFound();
    return { meta, bytes };
  }

  // ---------- internals ----------

  private async refreshRegistry(h: UnscopedHandle, request: VerificationRequest): Promise<VerificationRequest | null> {
    const r = await callAdapter('license-check', 'checkLicense', () => this.d.license.checkLicense(request.submission.licenseNumber), this.d.config.adapterTimeoutMs, this.d.logger);
    const result: RegistryResult = r.kind === 'ok' ? 'found' : r.kind === 'no_match' ? 'not_found' : 'unavailable';
    return h.setRegistryResult(request.id, result);
  }

  private async details(h: UnscopedHandle, request: VerificationRequest): Promise<RequestDetails> {
    const pharmacy = await h.getPharmacy(request.pharmacyId);
    if (!pharmacy) throw notFound();
    const history = (await h.listRequestsForPharmacy(request.pharmacyId)).filter((r) => r.id !== request.id);
    const registryKind = REGISTRY_KINDS.includes(request.kind);
    const pending = request.status === 'pending';
    const blocked = pending && registryKind && pharmacy.locationStatus !== 'confirmed' ? LOCATION_BLOCK : null;
    return {
      id: request.id,
      pharmacyId: pharmacy.id,
      pharmacyName: pharmacy.name,
      kind: request.kind,
      status: request.status,
      submittedAt: request.submittedAt,
      submission: request.submission,
      currentReviewedAccessibility: request.kind === 'accessibility_change' ? request.currentReviewedAccessibility : pharmacy.accessibilityReviewed,
      requestedAccessibility: request.kind === 'accessibility_change' ? request.requestedAccessibility : request.submission.accessibility,
      locationStatus: pharmacy.locationStatus,
      pharmacyStatus: pharmacy.verificationStatus,
      registryResult: request.registryResult,
      documentAvailable: request.documentId !== null,
      decidedAt: request.decidedAt,
      reason: request.reason,
      overrideReason: request.overrideReason,
      approveBlockedReason: blocked,
      overrideRequired: pending && registryKind && request.registryResult !== 'found',
      history: history.map((r) => ({ id: r.id, kind: r.kind, status: r.status, submittedAt: r.submittedAt, decidedAt: r.decidedAt, reason: r.reason })),
    };
  }
}

export type { Address };
