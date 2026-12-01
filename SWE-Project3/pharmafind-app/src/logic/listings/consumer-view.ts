import type { Accessibility, CatalogProduct, Listing } from '@/data/db/entities';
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
  prescriptionLabel: PrescriptionLabel;
  stockStatus: 'In stock' | 'Out of stock';
  /** Decimal string with exactly two decimals. */
  price: string;
}

export type PrescriptionLabel = 'Prescription only' | 'Available without a prescription';

/** The one prescription label used on every screen (consumers and staff), in words (FR-016, Principle VIII). */
export function prescriptionLabel(prescriptionOnly: boolean): PrescriptionLabel {
  return prescriptionOnly ? 'Prescription only' : 'Available without a prescription';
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
    prescriptionLabel: prescriptionLabel(product.prescriptionOnly),
    stockStatus: listing.stock > 0 ? 'In stock' : 'Out of stock',
    price: formatPrice(listing.priceCents),
  };
}

/** Freshness is one time per pharmacy: older than `staleHours` means every listing is likely out of date. */
export function isStale(reference: Date | null, now: Date, staleHours: number): boolean {
  if (!reference) return false;
  return now.getTime() - reference.getTime() > staleHours * 3_600_000;
}

// ---------- feature 003: what a visitor sees in search, comparison and details ----------

/**
 * One line of a result: the exact product presentation, "In stock" (only stock above zero is ever listed,
 * and exact counts are never sent), and the price as a decimal string with exactly two decimals. Presentation
 * and prescription status come from the catalog product (Principle VIII). Cites data-model.md ResultLine.catalogId,
 * ResultLine.medicine, ResultLine.brandName, ResultLine.genericName, ResultLine.dosageForm, ResultLine.strength,
 * ResultLine.packSize, ResultLine.prescriptionOnly, ResultLine.prescriptionLabel, ResultLine.stockStatus, ResultLine.price.
 */
export interface ResultLine {
  catalogId: string;
  /** The generic name: lines for different medicines are never presented as interchangeable (FR-015a). */
  medicine: string;
  brandName: string;
  genericName: string;
  dosageForm: string;
  strength: string;
  packSize: string;
  prescriptionOnly: boolean;
  prescriptionLabel: PrescriptionLabel;
  stockStatus: 'In stock';
  price: string;
}

export function toResultLine(product: CatalogProduct, priceCents: number): ResultLine {
  return {
    catalogId: product.catalogId,
    medicine: product.genericName,
    brandName: product.brandName,
    genericName: product.genericName,
    dosageForm: product.dosageForm,
    strength: product.strength,
    packSize: product.packSize,
    prescriptionOnly: product.prescriptionOnly,
    prescriptionLabel: prescriptionLabel(product.prescriptionOnly),
    stockStatus: 'In stock',
    price: formatPrice(priceCents),
  };
}

/** Wheelchair access from the administrator-reviewed value only; unknown or never reviewed shows no flag (FR-017, FR-017a). */
export interface AccessibilityView {
  state: 'yes' | 'no' | null;
  text: 'Wheelchair accessible' | 'Not wheelchair accessible' | null;
}

export function accessibilityView(reviewed: Accessibility | null): AccessibilityView {
  if (reviewed === 'yes') return { state: 'yes', text: 'Wheelchair accessible' };
  if (reviewed === 'no') return { state: 'no', text: 'Not wheelchair accessible' };
  return { state: null, text: null };
}

/** The pharmacy's single reference time: the latest update that counts, else its first verification (002 R-08). */
export function referenceTime(lastCountingSyncAt: Date | null, firstVerifiedAt: Date | null): Date | null {
  return lastCountingSyncAt ?? firstVerifiedAt;
}

/** A deterministic, readable instant: "2026-12-01 14:30 UTC". */
export function formatInstant(d: Date): string {
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
}

export interface FreshnessView {
  lastUpdated: string | null;
  stale: boolean;
  freshnessText: string;
}

/**
 * The pharmacy's one last-updated time with a label in words. More than `staleHours` old (or no time at all)
 * means every one of its lines is "Likely out of date" (FR-018). Cites data-model.md PharmacyGroup.lastUpdated,
 * PharmacyGroup.stale, PharmacyGroup.freshnessText.
 */
export function freshnessView(reference: Date | null, now: Date, staleHours: number): FreshnessView {
  if (!reference) return { lastUpdated: null, stale: true, freshnessText: 'No update recorded. Likely out of date.' };
  const stale = isStale(reference, now, staleHours);
  const when = formatInstant(reference);
  return {
    lastUpdated: reference.toISOString(),
    stale,
    freshnessText: stale ? `Likely out of date: last updated ${when}` : `Last updated ${when}`,
  };
}

/** Always this exact text on every verified pharmacy (PharmacyGroup.verifiedBadge). */
export const VERIFIED_BADGE = 'Verified pharmacy' as const;
