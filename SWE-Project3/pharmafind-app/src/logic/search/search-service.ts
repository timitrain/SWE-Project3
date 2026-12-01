import type { GeocodingAdapter } from '@/data/adapters/geocoding/port';
import type { CatalogRepository } from '@/data/db/ports';
import type { VisibilityService } from '@/logic/pharmacy/visibility';
import type { AppConfig } from '@/shared/config';
import type { Clock } from '@/shared/clock';
import type { Logger } from '@/shared/logger';
import { isFarFromRegion } from './geo';
import { resolveOrigin, type OriginInput } from './origin-resolver';
import { groupByPharmacy, pageOf, rankPharmacies, toGroup, type PharmacyGroup } from './result-builder';
import { validateTerm } from './search-term';

/**
 * Consumer search (US1, FR-001 to FR-014). A pure function of the request, the repositories, the adapters and
 * the Clock: nothing is remembered between requests. Only verified pharmacies with stock above zero for active
 * products are ever read (through the public projection). Cites data-model.md SearchResponse.outcome,
 * SearchResponse.message, SearchResponse.origin, SearchResponse.distanceAvailable, SearchResponse.notices,
 * SearchResponse.filter, SearchResponse.medicines, SearchResponse.pharmacies.
 */
export interface SearchRequest {
  term: string;
  origin?: OriginInput;
  accessibleOnly?: boolean;
  page?: number;
}

export type SearchOutcome = 'results' | 'no_product_match' | 'none_in_stock' | 'none_accessible';

export interface SearchResponse {
  outcome: SearchOutcome;
  message: string | null;
  origin: { lat: number; lng: number } | null;
  distanceAvailable: boolean;
  notices: string[];
  filter: { accessibleOnly: boolean; hiddenUnknownAccessibility: number };
  medicines: string[];
  page: number;
  pageSize: number;
  pageCount: number;
  totalPharmacies: number;
  pharmacies: PharmacyGroup[];
}

export interface SearchDeps {
  catalog: CatalogRepository;
  visibility: VisibilityService;
  geocoder: GeocodingAdapter;
  clock: Clock;
  config: AppConfig;
  logger: Logger;
}

export class SearchService {
  constructor(private readonly d: SearchDeps) {}

  async search(request: SearchRequest): Promise<SearchResponse> {
    const { config } = this.d;
    const term = validateTerm(request.term, config);
    const resolved = await resolveOrigin(request.origin, this.d);
    const origin = resolved.kind === 'resolved' ? resolved.point : null;
    const base = {
      origin,
      distanceAvailable: origin !== null,
      notices: [] as string[],
      filter: { accessibleOnly: request.accessibleOnly === true, hiddenUnknownAccessibility: 0 },
      medicines: [] as string[],
      pageSize: config.searchPageSize,
    };
    // Degradation in words (FR-009, FR-010, Principle IV): results always come back, and the visitor is told what is limited.
    if (origin === null) {
      base.notices.push('We could not look up that address right now, so results are in alphabetical order and distances are not shown. Try again later, or use your current location.');
    } else if (isFarFromRegion(origin, config)) {
      base.notices.push('That location is outside the area these pharmacies cover, so the distances shown are long. Results are still ordered nearest first.');
    }
    const empty = (outcome: SearchOutcome, message: string): SearchResponse => ({
      ...base,
      outcome,
      message,
      page: 1,
      pageCount: 1,
      totalPharmacies: 0,
      pharmacies: [],
    });

    const matched = await this.d.catalog.matchByNamePrefix(term);
    if (matched.length === 0) return empty('no_product_match', `No medicine matches “${term}”. Check the spelling and try again.`);

    const products = new Map(matched.map((p) => [p.catalogId, p]));
    const rows = await this.d.visibility.listingsFor([...products.keys()]);
    const allEntries = groupByPharmacy(rows, products, origin);
    if (allEntries.length === 0) {
      return empty('none_in_stock', `No pharmacy has “${term}” in stock right now. Try again later, or check the spelling.`);
    }

    // The wheelchair filter (FR-021 to FR-023): only the administrator-reviewed value counts, so a pending change
    // is judged by the last reviewed value. Pharmacies hidden only because their access is unknown are counted.
    const accessibleOnly = request.accessibleOnly === true;
    const entries = accessibleOnly ? allEntries.filter((e) => e.row.accessibilityReviewed === 'yes') : allEntries;
    const hiddenUnknown = accessibleOnly ? allEntries.filter((e) => e.row.accessibilityReviewed === null || e.row.accessibilityReviewed === 'unknown').length : 0;
    base.filter = { accessibleOnly, hiddenUnknownAccessibility: hiddenUnknown };
    if (hiddenUnknown > 0) {
      base.notices.push(`${hiddenUnknown} pharmac${hiddenUnknown === 1 ? 'y was' : 'ies were'} left out because their wheelchair accessibility is not known.`);
    }
    if (entries.length === 0) {
      return empty('none_accessible', `No wheelchair accessible pharmacy has “${term}” in stock right now. Turn the wheelchair filter off to see every pharmacy that has it.`);
    }

    const ranked = rankPharmacies(entries);
    const now = this.d.clock.now();
    const { page, pageCount, slice } = pageOf(ranked, request.page ?? 1, config.searchPageSize);
    const pharmacies = slice.map((e) => toGroup(e, origin, now, config));
    const medicines = [...new Set(ranked.flatMap((e) => e.listings.map((l) => l.product.genericName)))].sort((a, b) => a.localeCompare(b));
    return { ...base, outcome: 'results', message: null, medicines, page, pageCount, totalPharmacies: ranked.length, pharmacies };
  }
}
