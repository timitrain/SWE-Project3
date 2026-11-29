import { conflict, notFound } from '@/shared/errors';
import type { LicenseDocument, Pharmacy, VerificationRequest } from '../entities';
import type { NewRegistration, PharmacyChange, PharmacyScope, PharmacyScopedAccess } from '../ports';
import { clone, type MemoryStore } from './store';

/**
 * Scoped access to pharmacy-owned data (constitution Principle II). Every method uses only the
 * scope's pharmacy (data-model.md Pharmacy.ownerAccountId, VerificationRequest.pharmacyId,
 * LicenseDocument.pharmacyId); rows of other pharmacies are indistinguishable from nonexistent ones.
 * Pharmacy.version is a compare-and-set guard (data-model.md Pharmacy.version).
 */
export class MemoryPharmacyScopedAccess implements PharmacyScopedAccess {
  constructor(private readonly store: MemoryStore) {}

  private ownPharmacy(scope: PharmacyScope): Pharmacy | null {
    const p = this.store.pharmacies.get(scope.pharmacyId);
    return p && p.ownerAccountId === scope.accountId ? p : null;
  }

  async getPharmacy(scope: PharmacyScope): Promise<Pharmacy | null> {
    const p = this.ownPharmacy(scope);
    return p ? clone(p) : null;
  }

  async listRequests(scope: PharmacyScope): Promise<VerificationRequest[]> {
    if (!this.ownPharmacy(scope)) return [];
    return [...this.store.requests.values()]
      .filter((r) => r.pharmacyId === scope.pharmacyId)
      .sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime())
      .map(clone);
  }

  async getRequest(scope: PharmacyScope, requestId: string): Promise<VerificationRequest | null> {
    if (!this.ownPharmacy(scope)) return null;
    const r = this.store.requests.get(requestId);
    return r && r.pharmacyId === scope.pharmacyId ? clone(r) : null;
  }

  async getDocument(scope: PharmacyScope, documentId: string): Promise<LicenseDocument | null> {
    if (!this.ownPharmacy(scope)) return null;
    const d = this.store.documents.get(documentId);
    return d && d.pharmacyId === scope.pharmacyId ? clone(d) : null;
  }

  async submitChange(scope: PharmacyScope, change: PharmacyChange): Promise<Pharmacy> {
    const pharmacy = this.ownPharmacy(scope);
    if (!pharmacy) throw notFound('Pharmacy not found.');
    if (pharmacy.version !== change.expectedVersion) throw conflict('The pharmacy was changed by someone else. Reload and try again.');
    if (change.newRequest && change.newRequest.pharmacyId !== scope.pharmacyId) throw notFound('Pharmacy not found.');
    if (change.newDocument && change.newDocument.pharmacyId !== scope.pharmacyId) throw notFound('Pharmacy not found.');
    let existing: VerificationRequest | undefined;
    if (change.updateRequest) {
      existing = this.store.requests.get(change.updateRequest.id);
      if (!existing || existing.pharmacyId !== scope.pharmacyId) throw notFound('Request not found.');
    }
    // All checks passed: apply as one unit.
    const next: Pharmacy = { ...pharmacy, ...clone(change.patch), version: pharmacy.version + 1 };
    this.store.pharmacies.set(next.id, next);
    if (change.newDocument) this.store.documents.set(change.newDocument.id, clone(change.newDocument));
    if (change.newRequest) this.store.requests.set(change.newRequest.id, clone(change.newRequest));
    if (existing && change.updateRequest) {
      this.store.requests.set(existing.id, { ...existing, ...clone(change.updateRequest.patch), version: existing.version + 1 });
    }
    return clone(next);
  }

  async registerPharmacy(accountId: string, input: NewRegistration): Promise<Pharmacy> {
    const account = this.store.accounts.get(accountId);
    if (!account) throw notFound('Account not found.');
    if (account.pharmacyId) throw conflict('Your account already has a pharmacy.');
    for (const p of this.store.pharmacies.values()) {
      if (p.ownerAccountId === accountId) throw conflict('Your account already has a pharmacy.');
    }
    if (input.pharmacy.ownerAccountId !== accountId) throw notFound('Account not found.');
    this.store.pharmacies.set(input.pharmacy.id, clone(input.pharmacy));
    this.store.requests.set(input.request.id, clone(input.request));
    this.store.documents.set(input.document.id, clone(input.document));
    this.store.accounts.set(accountId, { ...account, pharmacyId: input.pharmacy.id });
    return clone(input.pharmacy);
  }
}
