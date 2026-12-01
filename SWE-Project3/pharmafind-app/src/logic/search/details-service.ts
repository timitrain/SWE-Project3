import type { CatalogRepository } from '@/data/db/ports';
import type { GeocodingAdapter } from '@/data/adapters/geocoding/port';
import type { GeoPoint } from '@/data/db/entities';
import { toResultLine, type ResultLine } from '@/logic/listings/consumer-view';
import type { VisibilityService } from '@/logic/pharmacy/visibility';
import type { AppConfig } from '@/shared/config';
import type { Clock } from '@/shared/clock';
import { pharmacyUnavailable } from '@/shared/errors';
import type { Logger } from '@/shared/logger';
import { compareLines, pharmacyFields, type PharmacyFields } from './result-builder';
import { resolveOrigin, type OriginInput } from './origin-resolver';
import { validateTerm } from './search-term';

/**
 * One pharmacy's details (US4, FR-025): contact details, badge, accessibility, freshness and every matching
 * in-stock presentation for the search term. Only a verified pharmacy is ever returned; anything else is the same
 * `pharmacy_unavailable` as a missing one. Cites data-model.md PharmacyGroup.pharmacyId, PharmacyGroup.phone,
 * PharmacyGroup.contactEmail, PharmacyGroup.lines.
 */
export interface DetailsRequest {
  term: string;
  origin?: OriginInput;
}

export interface DetailsResponse {
  pharmacy: PharmacyFields;
  lines: ResultLine[];
}

export interface DetailsDeps {
  catalog: CatalogRepository;
  visibility: VisibilityService;
  geocoder: GeocodingAdapter;
  clock: Clock;
  config: AppConfig;
  logger: Logger;
}

export class DetailsService {
  constructor(private readonly d: DetailsDeps) {}

  async details(pharmacyId: string, request: DetailsRequest): Promise<DetailsResponse> {
    const term = validateTerm(request.term, this.d.config);
    const row = await this.d.visibility.pharmacy(pharmacyId);
    if (!row) throw pharmacyUnavailable();

    // Distance only when coordinates are known; a problem with a typed address just means no distance here.
    let origin: GeoPoint | null = null;
    if (request.origin) {
      try {
        const r = await resolveOrigin(request.origin, this.d);
        origin = r.kind === 'resolved' ? r.point : null;
      } catch {
        origin = null;
      }
    }

    const matched = await this.d.catalog.matchByNamePrefix(term);
    const products = new Map(matched.map((p) => [p.catalogId, p]));
    const rows = (await this.d.visibility.listingsFor([...products.keys()])).filter((r) => r.pharmacyId === pharmacyId);
    const lines = rows
      .flatMap((r) => {
        const product = products.get(r.catalogId);
        return product && product.status === 'active' ? [{ product, priceCents: r.priceCents }] : [];
      })
      .sort(compareLines)
      .map((l) => toResultLine(l.product, l.priceCents));
    return { pharmacy: pharmacyFields(row, origin, this.d.clock.now(), this.d.config), lines };
  }
}
