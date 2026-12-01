import type { CatalogRepository } from '@/data/db/ports';
import { toResultLine } from '@/logic/listings/consumer-view';
import type { VisibilityService } from '@/logic/pharmacy/visibility';
import type { AppConfig } from '@/shared/config';
import type { Clock } from '@/shared/clock';
import { compareDifferentMedicine, compareDuplicate, compareItemUnavailable, compareTooFew, compareTooMany } from '@/shared/errors';
import { pharmacyFields, type PharmacyFields } from './result-builder';
import type { ResultLine } from '@/logic/listings/consumer-view';

/**
 * Compare (US4, FR-024, FR-026, research R-07): the rules are enforced here, never in the screen. The selection
 * lives only in the visitor's browser: every change and the comparison itself arrive as one complete request, and
 * the answer is built from the data at that moment, so nothing is remembered and nothing stale is shown.
 * Cites data-model.md ResultLine.medicine, ResultLine.dosageForm, ResultLine.strength, ResultLine.packSize,
 * PharmacyGroup.distanceMiles.
 */
export interface CompareRequest {
  items: Array<{ pharmacyId: string; catalogId: string }>;
  origin?: { kind: 'coords'; lat: number; lng: number };
  purpose: 'select' | 'view';
}

export interface ComparedItem extends PharmacyFields {
  line: ResultLine;
}

export interface CompareResponse {
  medicine: string;
  items: ComparedItem[];
}

export interface CompareDeps {
  catalog: CatalogRepository;
  visibility: VisibilityService;
  clock: Clock;
  config: AppConfig;
}

export class CompareService {
  constructor(private readonly d: CompareDeps) {}

  async compare(request: CompareRequest): Promise<CompareResponse> {
    const { config } = this.d;
    const { items } = request;
    if (items.length > config.compareMax) throw compareTooMany(config.compareMax);
    const keys = items.map((i) => `${i.pharmacyId}|${i.catalogId}`);
    if (new Set(keys).size !== keys.length) throw compareDuplicate();
    if (request.purpose === 'view' && items.length < config.compareMin) throw compareTooFew();

    const catalogIds = [...new Set(items.map((i) => i.catalogId))];
    const [rows, products] = await Promise.all([this.d.visibility.listingsFor(catalogIds), this.d.catalog.getMany(catalogIds)]);
    const origin = request.origin ? { lat: request.origin.lat, lng: request.origin.lng } : null;
    const now = this.d.clock.now();

    const built: ComparedItem[] = [];
    for (const item of items) {
      const row = rows.find((r) => r.pharmacyId === item.pharmacyId && r.catalogId === item.catalogId);
      const product = products.get(item.catalogId);
      // Still a verified pharmacy's in-stock listing of an active product, or the selection is no longer valid.
      if (!row || !product || product.status !== 'active') throw compareItemUnavailable();
      built.push({ ...pharmacyFields(row, origin, now, config), line: toResultLine(product, row.priceCents) });
    }
    const medicines = new Set(built.map((b) => b.line.genericName.toLowerCase()));
    if (medicines.size > 1) throw compareDifferentMedicine();
    return { medicine: built[0]?.line.genericName ?? '', items: built };
  }
}
