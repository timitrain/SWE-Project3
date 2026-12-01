import type { Clock } from '@/shared/clock';
import type { IdGenerator } from '@/shared/ids';
import type { Account, FeedSettings, LicenseDocument, Pharmacy, RegistryResult, RequestKind, RequestStatus, VerificationRequest } from '../entities';
import type { Actor, PharmacyFreshness, PharmacyScope, DecideInput, DecideOutcome, LocationPatch, RevokeInput, RevokeOutcome, UnscopedAccess, UnscopedHandle } from '../ports';
import { createPharmacyScope } from '../ports';
import { AUDIT_LIMIT, clone, type MemoryStore } from './store';

/**
 * Administrator and system access. Requires an explicit actor and writes an AuditEntry for every call
 * (constitution Principle II). The decision operation is an atomic compare-and-set on
 * VerificationRequest.version and .status, applying the request and pharmacy changes together
 * (data-model.md VerificationRequest.version, VerificationRequest.status, VerificationRequest.decidedBy,
 * VerificationRequest.decidedAt, Pharmacy.version).
 */
export class MemoryUnscopedAccess implements UnscopedAccess {
  constructor(
    private readonly store: MemoryStore,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  forActor(actor: Actor): UnscopedHandle {
    if (!actor || !/^(admin|system):.+/.test(actor)) throw new Error('Unscoped access requires an explicit actor');
    const audit = (action: string, targetType: string, targetId: string, detail: string | null = null) => {
      this.store.audit.push({ id: this.ids.next('aud'), at: this.clock.now(), actor, action, targetType, targetId, detail });
      if (this.store.audit.length > AUDIT_LIMIT) this.store.audit.splice(0, this.store.audit.length - AUDIT_LIMIT);
    };
    const store = this.store;

    return {
      async listRequests(filter?: { status?: RequestStatus; kind?: RequestKind }): Promise<VerificationRequest[]> {
        audit('list_requests', 'request', '*', JSON.stringify(filter ?? {}));
        return [...store.requests.values()]
          .filter((r) => (!filter?.status || r.status === filter.status) && (!filter?.kind || r.kind === filter.kind))
          .sort((a, b) => {
            if (a.status === 'pending' && b.status !== 'pending') return -1;
            if (b.status === 'pending' && a.status !== 'pending') return 1;
            return a.submittedAt.getTime() - b.submittedAt.getTime();
          })
          .map(clone);
      },
      async listRequestsForPharmacy(pharmacyId: string): Promise<VerificationRequest[]> {
        audit('list_requests_for_pharmacy', 'pharmacy', pharmacyId);
        return [...store.requests.values()]
          .filter((r) => r.pharmacyId === pharmacyId)
          .sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime())
          .map(clone);
      },
      async getRequest(id: string): Promise<VerificationRequest | null> {
        audit('get_request', 'request', id);
        const r = store.requests.get(id);
        return r ? clone(r) : null;
      },
      async getPharmacy(id: string): Promise<Pharmacy | null> {
        audit('get_pharmacy', 'pharmacy', id);
        const p = store.pharmacies.get(id);
        return p ? clone(p) : null;
      },
      async getDocumentForRequest(requestId: string): Promise<LicenseDocument | null> {
        audit('get_document', 'request', requestId);
        const r = store.requests.get(requestId);
        if (!r?.documentId) return null;
        const d = store.documents.get(r.documentId);
        return d ? clone(d) : null;
      },
      async setRegistryResult(requestId: string, result: RegistryResult): Promise<VerificationRequest | null> {
        audit('set_registry_result', 'request', requestId, result);
        const r = store.requests.get(requestId);
        if (!r) return null;
        const next = { ...r, registryResult: result };
        store.requests.set(requestId, next);
        return clone(next);
      },
      async decide(input: DecideInput): Promise<DecideOutcome> {
        const request = store.requests.get(input.requestId);
        if (!request) return { kind: 'conflict', request: null };
        if (request.status !== 'pending' || request.version !== input.expectedRequestVersion) {
          return { kind: 'conflict', request: clone(request) };
        }
        const pharmacy = store.pharmacies.get(request.pharmacyId);
        if (!pharmacy) return { kind: 'conflict', request: clone(request) };
        const nextRequest: VerificationRequest = { ...request, ...clone(input.requestPatch), version: request.version + 1 };
        const nextPharmacy: Pharmacy = input.pharmacyPatch
          ? { ...pharmacy, ...clone(input.pharmacyPatch), version: pharmacy.version + 1 }
          : pharmacy;
        store.requests.set(nextRequest.id, nextRequest);
        store.pharmacies.set(nextPharmacy.id, nextPharmacy);
        audit(input.auditAction, 'request', nextRequest.id, nextRequest.status);
        return { kind: 'ok', request: clone(nextRequest), pharmacy: clone(nextPharmacy) };
      },
      async revoke(input: RevokeInput): Promise<RevokeOutcome> {
        const pharmacy = store.pharmacies.get(input.pharmacyId);
        const request = store.requests.get(input.requestId);
        if (!pharmacy || !request || request.pharmacyId !== pharmacy.id) return { kind: 'conflict' };
        if (pharmacy.verificationStatus !== 'verified' || pharmacy.version !== input.expectedPharmacyVersion) return { kind: 'conflict' };
        const nextPharmacy: Pharmacy = { ...pharmacy, ...clone(input.pharmacyPatch), version: pharmacy.version + 1 };
        const nextRequest: VerificationRequest = { ...request, ...clone(input.requestPatch), version: request.version + 1 };
        store.pharmacies.set(nextPharmacy.id, nextPharmacy);
        store.requests.set(nextRequest.id, nextRequest);
        audit('revoke_pharmacy', 'pharmacy', pharmacy.id, input.requestPatch.revokeReason ?? null);
        return { kind: 'ok', request: clone(nextRequest), pharmacy: clone(nextPharmacy) };
      },
      async listPharmaciesNeedingLocation(): Promise<Pharmacy[]> {
        audit('list_pharmacies_needing_location', 'pharmacy', '*');
        return [...store.pharmacies.values()].filter((p) => p.locationStatus === 'not_yet_confirmed').map(clone);
      },
      async updateLocation(pharmacyId: string, patch: LocationPatch): Promise<Pharmacy | null> {
        audit('update_location', 'pharmacy', pharmacyId, patch.locationStatus);
        const p = store.pharmacies.get(pharmacyId);
        if (!p) return null;
        const next: Pharmacy = { ...p, ...clone(patch), version: p.version + 1 };
        store.pharmacies.set(pharmacyId, next);
        return clone(next);
      },
      async scopeFor(pharmacyId: string): Promise<PharmacyScope | null> {
        if (!actor.startsWith('system:')) throw new Error('scopeFor is for system jobs only');
        audit('scope_for_pharmacy', 'pharmacy', pharmacyId);
        const p = store.pharmacies.get(pharmacyId);
        return p ? createPharmacyScope(p.ownerAccountId, p.id) : null;
      },
      async listEnabledFeedsDue(now: Date): Promise<FeedSettings[]> {
        audit('list_enabled_feeds_due', 'feed', '*');
        return [...store.feeds.values()]
          .filter((f) => f.enabled && f.nextPullAt !== null && f.nextPullAt.getTime() <= now.getTime())
          .map(clone);
      },
      async listVerifiedPharmaciesWithFreshness(): Promise<PharmacyFreshness[]> {
        audit('list_verified_pharmacies_with_freshness', 'pharmacy', '*');
        const out: PharmacyFreshness[] = [];
        for (const pharmacy of store.pharmacies.values()) {
          if (pharmacy.verificationStatus !== 'verified') continue;
          let lastCountingSyncAt: Date | null = null;
          for (const r of store.syncRecords) {
            if (r.pharmacyId === pharmacy.id && r.counts && (!lastCountingSyncAt || r.at.getTime() > lastCountingSyncAt.getTime())) lastCountingSyncAt = r.at;
          }
          let firstVerifiedAt: Date | null = null;
          for (const req of store.requests.values()) {
            if (req.pharmacyId !== pharmacy.id || req.status !== 'approved' || !req.decidedAt) continue;
            if (req.kind !== 'registration' && req.kind !== 'resubmission') continue;
            if (!firstVerifiedAt || req.decidedAt.getTime() < firstVerifiedAt.getTime()) firstVerifiedAt = req.decidedAt;
          }
          out.push({ pharmacy: clone(pharmacy), lastCountingSyncAt: lastCountingSyncAt ? new Date(lastCountingSyncAt) : null, firstVerifiedAt: firstVerifiedAt ? new Date(firstVerifiedAt) : null });
        }
        return out;
      },
      async getOwnerAccount(pharmacyId: string): Promise<Account | null> {
        audit('get_owner_account', 'pharmacy', pharmacyId);
        const p = store.pharmacies.get(pharmacyId);
        const a = p ? store.accounts.get(p.ownerAccountId) : undefined;
        return a ? clone(a) : null;
      },
    };
  }
}
