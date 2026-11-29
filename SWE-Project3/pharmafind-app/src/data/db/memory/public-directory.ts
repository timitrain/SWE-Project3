import type { PublicDirectory, PublicPharmacyRow } from '../ports';
import type { MemoryStore } from './store';

/**
 * Public projection of verified pharmacies (FR-023, FR-023a). Exposes only name, address, phone and
 * the administrator-reviewed accessibility value (data-model.md Pharmacy.verificationStatus,
 * Pharmacy.accessibilityReviewed); never claims under review, license numbers or owners.
 */
export class MemoryPublicDirectory implements PublicDirectory {
  constructor(private readonly store: MemoryStore) {}

  async listVerified(): Promise<PublicPharmacyRow[]> {
    return [...this.store.pharmacies.values()]
      .filter((p) => p.verificationStatus === 'verified')
      .map((p) => ({
        id: p.id,
        name: p.name,
        address: { ...p.address },
        phone: p.phone,
        accessibility: p.accessibilityReviewed,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}
