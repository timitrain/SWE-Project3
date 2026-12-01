import type { CatalogProduct, Listing } from '@/data/db/entities';
import type { CatalogRepository, PharmacyDataAccess, PharmacyScope } from '@/data/db/ports';
import { type CatalogProductView, toProductView } from '@/logic/catalog/catalog-service';
import { catalogUnknown, productDiscontinued, validationError } from '@/shared/errors';
import type { Clock } from '@/shared/clock';
import type { IdGenerator } from '@/shared/ids';
import { formatPrice } from '@/shared/money';
import { validateListing, type ListingInputText } from './listing-validation';

/**
 * Manual entry (US1, FR-001 to FR-003a). A listing stores only stock and price: presentation and Rx status
 * are always read from the catalog (FR-035). Cites data-model.md Listing.pharmacyId, Listing.catalogId,
 * Listing.stock, Listing.priceCents, Listing.updatedAt, SyncRecord.source, SyncRecord.counts.
 */
export interface ListingView {
  catalogId: string;
  stock: number;
  /** Decimal string with exactly two decimals. */
  price: string;
  product: CatalogProductView;
  discontinuedNotice: string | null;
  updatedAt: string;
}

export type AfterCountingUpdate = (pharmacyId: string) => Promise<void>;

export interface ListingDeps {
  data: PharmacyDataAccess;
  catalog: CatalogRepository;
  clock: Clock;
  ids: IdGenerator;
  afterCountingUpdate: AfterCountingUpdate;
}

export function toListingView(l: Listing, product: CatalogProduct): ListingView {
  return {
    catalogId: l.catalogId,
    stock: l.stock,
    price: formatPrice(l.priceCents),
    product: toProductView(product),
    discontinuedNotice: product.status === 'discontinued' ? 'This product is discontinued. It is hidden from consumers. Set its stock to 0 to remove it.' : null,
    updatedAt: l.updatedAt.toISOString(),
  };
}

export class ListingService {
  constructor(private readonly d: ListingDeps) {}

  async list(scope: PharmacyScope): Promise<{ listings: ListingView[]; feedEnabled: boolean }> {
    const rows = await this.d.data.listListings(scope);
    const products = await this.d.catalog.getMany(rows.map((r) => r.catalogId));
    const listings: ListingView[] = [];
    for (const r of rows) {
      const p = products.get(r.catalogId);
      if (p) listings.push(toListingView(r, p));
    }
    const feed = await this.d.data.getFeedSettings(scope);
    return { listings, feedEnabled: feed?.enabled === true };
  }

  async save(
    scope: PharmacyScope,
    catalogId: string,
    input: ListingInputText,
  ): Promise<{ listing: ListingView; changed: boolean; lastSuccessfulUpdate: string | null }> {
    const product = await this.d.catalog.get(catalogId);
    if (!product) throw catalogUnknown();
    const existing = await this.d.data.getListing(scope, catalogId);
    const checked = validateListing(input, product, { existingListing: existing !== null });
    if (!checked.ok) {
      const fields: Record<string, string> = {};
      let discontinued = false;
      for (const f of checked.failures) {
        if (f.code === 'discontinued_product') discontinued = true;
        else fields[f.field] = f.reason;
      }
      if (Object.keys(fields).length > 0) throw validationError('Some details are not valid. Check the highlighted fields.', fields);
      if (discontinued) throw productDiscontinued();
      throw validationError('The listing is not valid.');
    }
    const now = this.d.clock.now();
    const { listing, changed } = await this.d.data.upsertListing(scope, {
      catalogId,
      stock: checked.stock,
      priceCents: checked.priceCents,
      syncIfChanged: { id: this.d.ids.next('syn'), pharmacyId: scope.pharmacyId, source: 'manual', at: now, counts: true, importId: null },
    });
    if (changed) await this.d.afterCountingUpdate(scope.pharmacyId);
    const last = await this.d.data.latestCountingSync(scope);
    return { listing: toListingView(listing, product), changed, lastSuccessfulUpdate: last ? last.at.toISOString() : null };
  }
}
