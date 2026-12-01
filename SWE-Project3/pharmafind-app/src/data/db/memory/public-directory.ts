import type { Pharmacy } from '../entities';
import type { PublicDirectory, PublicListingRow, PublicPharmacyDetailsRow, PublicPharmacyRow } from '../ports';
import type { MemoryStore } from './store';

/**
 * Public projection of verified pharmacies (001 FR-023, FR-023a; 003 FR-011, FR-014, FR-017a). Exposes only
 * public fields: name, address, phone, optional public contact email, confirmed location, the
 * administrator-reviewed accessibility value (never the claimed or pending one), the freshness inputs and,
 * for listings, catalog ID, stock above zero and price. Never license numbers, owners, feed settings,
 * imports or versions. Cites data-model.md PublicListingRow.* (feature 003) and Pharmacy.verificationStatus,
 * Pharmacy.accessibilityReviewed (feature 001).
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

  /** The pharmacy fields of a verified pharmacy with a name, an address and a confirmed location; otherwise null. */
  private publicFields(p: Pharmacy): PublicPharmacyDetailsRow | null {
    if (p.verificationStatus !== 'verified') return null;
    if (!p.name || !p.address?.line1 || !p.address.city || !p.address.state || !p.address.postalCode) return null;
    if (!p.location || p.locationStatus !== 'confirmed') return null;
    let lastCountingSyncAt: Date | null = null;
    for (const r of this.store.syncRecords) {
      if (r.pharmacyId === p.id && r.counts && (!lastCountingSyncAt || r.at.getTime() > lastCountingSyncAt.getTime())) lastCountingSyncAt = r.at;
    }
    let firstVerifiedAt: Date | null = null;
    for (const req of this.store.requests.values()) {
      if (req.pharmacyId !== p.id || req.status !== 'approved' || !req.decidedAt) continue;
      if (req.kind !== 'registration' && req.kind !== 'resubmission') continue;
      if (!firstVerifiedAt || req.decidedAt.getTime() < firstVerifiedAt.getTime()) firstVerifiedAt = req.decidedAt;
    }
    return {
      pharmacyId: p.id,
      name: p.name,
      address: { ...p.address },
      phone: p.phone,
      contactEmail: p.contactEmail,
      location: { ...p.location },
      accessibilityReviewed: p.accessibilityReviewed,
      lastCountingSyncAt: lastCountingSyncAt ? new Date(lastCountingSyncAt) : null,
      firstVerifiedAt: firstVerifiedAt ? new Date(firstVerifiedAt) : null,
    };
  }

  async listingsFor(catalogIds: string[]): Promise<PublicListingRow[]> {
    const wanted = new Set(catalogIds);
    if (wanted.size === 0) return [];
    const byPharmacy = new Map<string, PublicPharmacyDetailsRow | null>();
    const rows: PublicListingRow[] = [];
    for (const l of this.store.listings.values()) {
      if (!wanted.has(l.catalogId) || l.stock <= 0 || !Number.isInteger(l.priceCents) || l.priceCents <= 0) continue;
      let ph = byPharmacy.get(l.pharmacyId);
      if (ph === undefined) {
        const p = this.store.pharmacies.get(l.pharmacyId);
        ph = p ? this.publicFields(p) : null;
        byPharmacy.set(l.pharmacyId, ph);
      }
      if (!ph) continue;
      rows.push({ ...ph, address: { ...ph.address }, location: { ...ph.location }, catalogId: l.catalogId, stock: l.stock, priceCents: l.priceCents });
    }
    return rows;
  }

  async pharmacy(id: string): Promise<PublicPharmacyDetailsRow | null> {
    const p = this.store.pharmacies.get(id);
    return p ? this.publicFields(p) : null;
  }
}
