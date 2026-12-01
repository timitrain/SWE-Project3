import type { CatalogProduct, Listing } from '@/data/db/entities';
import { formatPrice } from '@/shared/money';

/**
 * The one function that turns a listing into what consumers see (FR-021, FR-035). The staff preview uses it
 * today and feature 003 MUST use it for search results, so the preview and consumer search cannot disagree.
 * Presentation and prescription-only status always come from the catalog product, never from the listing
 * (Principle VIII). Stock status is words ("In stock" or "Out of stock"). Discontinued products are not
 * shown to consumers. Cites data-model.md Listing.stock, Listing.priceCents, CatalogProduct.prescriptionOnly,
 * CatalogProduct.status.
 */
export interface ConsumerListing {
  catalogId: string;
  brandName: string;
  genericName: string;
  dosageForm: string;
  strength: string;
  packSize: string;
  prescriptionOnly: boolean;
  prescriptionLabel: 'Prescription only' | 'Over the counter';
  stockStatus: 'In stock' | 'Out of stock';
  /** Decimal string with exactly two decimals. */
  price: string;
}

export function toConsumerListing(listing: Listing, product: CatalogProduct): ConsumerListing | null {
  if (product.status === 'discontinued') return null;
  return {
    catalogId: product.catalogId,
    brandName: product.brandName,
    genericName: product.genericName,
    dosageForm: product.dosageForm,
    strength: product.strength,
    packSize: product.packSize,
    prescriptionOnly: product.prescriptionOnly,
    prescriptionLabel: product.prescriptionOnly ? 'Prescription only' : 'Over the counter',
    stockStatus: listing.stock > 0 ? 'In stock' : 'Out of stock',
    price: formatPrice(listing.priceCents),
  };
}

/** Freshness is one time per pharmacy: older than `staleHours` means every listing is likely out of date. */
export function isStale(reference: Date | null, now: Date, staleHours: number): boolean {
  if (!reference) return false;
  return now.getTime() - reference.getTime() > staleHours * 3_600_000;
}
