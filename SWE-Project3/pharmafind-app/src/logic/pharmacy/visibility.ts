import type { Accessibility, Address } from '@/data/db/entities';
import type { PublicDirectory, PublicListingRow, PublicPharmacyDetailsRow } from '@/data/db/ports';

/**
 * Consumer-facing visibility (plan T093, FR-023, FR-023a, FR-024): only verified pharmacies, with the
 * verified flag and only the administrator-reviewed accessibility value (a missing reviewed value means
 * "no information", never "accessible" or "not accessible"). Uses data-model.md
 * Pharmacy.verificationStatus and Pharmacy.accessibilityReviewed.
 */
export interface PublicPharmacy {
  id: string;
  name: string;
  address: Address;
  phone: string;
  verified: true;
  accessibility: Accessibility | null;
}

export class VisibilityService {
  constructor(private readonly directory: PublicDirectory) {}

  async listVerified(): Promise<PublicPharmacy[]> {
    const rows = await this.directory.listVerified();
    return rows.map((r) => ({ id: r.id, name: r.name, address: r.address, phone: r.phone, verified: true as const, accessibility: r.accessibility }));
  }

  /** Feature 003: in-stock listings of verified pharmacies for the given products, public fields only. */
  listingsFor(catalogIds: string[]): Promise<PublicListingRow[]> {
    return this.directory.listingsFor(catalogIds);
  }

  /** Feature 003: one verified pharmacy, or null (not verified and missing are indistinguishable). */
  pharmacy(id: string): Promise<PublicPharmacyDetailsRow | null> {
    return this.directory.pharmacy(id);
  }
}
