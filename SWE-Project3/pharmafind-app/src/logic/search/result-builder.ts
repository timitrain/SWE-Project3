import type { Address, CatalogProduct, GeoPoint } from '@/data/db/entities';
import type { PublicListingRow, PublicPharmacyDetailsRow } from '@/data/db/ports';
import {
  accessibilityView,
  freshnessView,
  referenceTime,
  toResultLine,
  VERIFIED_BADGE,
  type AccessibilityView,
  type ResultLine,
} from '@/logic/listings/consumer-view';
import type { AppConfig } from '@/shared/config';
import { distanceMiles, distanceText, roundMiles } from './geo';

/**
 * Turns public listing rows and catalog products into what a visitor sees: pharmacies grouped, one line per
 * matching presentation, ordered nearest first (alphabetical when distances are unavailable), one page at a
 * time (FR-007, FR-012, FR-013). Lines are built only for the requested page, so a long list never slows the
 * first page. Cites data-model.md PharmacyGroup.pharmacyId, PharmacyGroup.name, PharmacyGroup.address,
 * PharmacyGroup.distanceMiles, PharmacyGroup.distanceText, PharmacyGroup.verifiedBadge, PharmacyGroup.lines,
 * ResultLine.medicine, SearchResponse.page, SearchResponse.pageSize, SearchResponse.pageCount,
 * SearchResponse.totalPharmacies.
 */
export interface PharmacyFields {
  pharmacyId: string;
  name: string;
  address: Address;
  phone: string;
  contactEmail: string | null;
  distanceMiles: number | null;
  distanceText: string | null;
  verifiedBadge: typeof VERIFIED_BADGE;
  accessibility: AccessibilityView;
  lastUpdated: string | null;
  stale: boolean;
  freshnessText: string;
}

export interface PharmacyGroup extends PharmacyFields {
  lines: ResultLine[];
}

export type PharmacyRow = PublicPharmacyDetailsRow;

/** The pharmacy-level fields shared by search, comparison and details. */
export function pharmacyFields(row: PharmacyRow, origin: GeoPoint | null, now: Date, config: Pick<AppConfig, 'staleHours'>): PharmacyFields {
  const miles = origin ? distanceMiles(origin, row.location) : null;
  const fresh = freshnessView(referenceTime(row.lastCountingSyncAt, row.firstVerifiedAt), now, config.staleHours);
  return {
    pharmacyId: row.pharmacyId,
    name: row.name,
    address: { ...row.address },
    phone: row.phone,
    contactEmail: row.contactEmail,
    distanceMiles: miles === null ? null : roundMiles(miles),
    distanceText: miles === null ? null : distanceText(miles),
    verifiedBadge: VERIFIED_BADGE,
    accessibility: accessibilityView(row.accessibilityReviewed),
    lastUpdated: fresh.lastUpdated,
    stale: fresh.stale,
    freshnessText: fresh.freshnessText,
  };
}

const byText = (a: string, b: string) => a.toLowerCase().localeCompare(b.toLowerCase()) || a.localeCompare(b);

export function compareLines(a: { product: CatalogProduct }, b: { product: CatalogProduct }): number {
  return (
    byText(a.product.genericName, b.product.genericName) ||
    byText(a.product.brandName, b.product.brandName) ||
    byText(a.product.strength, b.product.strength) ||
    byText(a.product.packSize, b.product.packSize) ||
    a.product.catalogId.localeCompare(b.product.catalogId)
  );
}

export interface PharmacyEntry {
  row: PharmacyRow;
  miles: number | null;
  listings: Array<{ product: CatalogProduct; priceCents: number }>;
}

/** Groups rows by pharmacy; a row whose product is unknown or discontinued produces no line. */
export function groupByPharmacy(rows: PublicListingRow[], products: Map<string, CatalogProduct>, origin: GeoPoint | null): PharmacyEntry[] {
  const map = new Map<string, PharmacyEntry>();
  for (const r of rows) {
    const product = products.get(r.catalogId);
    if (!product || product.status !== 'active') continue;
    let e = map.get(r.pharmacyId);
    if (!e) {
      e = { row: r, miles: origin ? distanceMiles(origin, r.location) : null, listings: [] };
      map.set(r.pharmacyId, e);
    }
    e.listings.push({ product, priceCents: r.priceCents });
  }
  return [...map.values()];
}

/** Nearest first, ties by name then ID; with no origin, alphabetical by name then address then ID. */
export function rankPharmacies(entries: PharmacyEntry[]): PharmacyEntry[] {
  const addr = (e: PharmacyEntry) => `${e.row.address.line1} ${e.row.address.city} ${e.row.address.postalCode}`;
  return [...entries].sort((a, b) => {
    if (a.miles !== null && b.miles !== null && a.miles !== b.miles) return a.miles - b.miles;
    return byText(a.row.name, b.row.name) || byText(addr(a), addr(b)) || a.row.pharmacyId.localeCompare(b.row.pharmacyId);
  });
}

export function pageOf<T>(items: T[], page: number, size: number): { page: number; pageCount: number; slice: T[] } {
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const p = Math.min(Math.max(1, page), pageCount);
  return { page: p, pageCount, slice: items.slice((p - 1) * size, p * size) };
}

export function toGroup(e: PharmacyEntry, origin: GeoPoint | null, now: Date, config: Pick<AppConfig, 'staleHours'>): PharmacyGroup {
  return {
    ...pharmacyFields(e.row, origin, now, config),
    lines: [...e.listings].sort(compareLines).map((l) => toResultLine(l.product, l.priceCents)),
  };
}
