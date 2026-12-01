import type { CatalogRepository, PharmacyDataAccess, PharmacyScope, PharmacyScopedAccess } from '@/data/db/ports';
import type { Pharmacy, SyncSource } from '@/data/db/entities';
import { toFeedView, type FeedStateView } from '@/logic/feed/feed-view';
import { toImportSummary, type ImportSummaryView } from '@/logic/feed-import/import-view';
import { isStale, toConsumerListing, type ConsumerListing } from '@/logic/listings/consumer-view';
import type { AppConfig } from '@/shared/config';
import type { Clock } from '@/shared/clock';
import { notFound } from '@/shared/errors';

/**
 * Dashboard and consumer preview (US4, FR-018 to FR-021). Freshness is one time per pharmacy: the latest
 * update that counts (a manual save that changed data, an accepted file or pull), or, if there is none,
 * the time the pharmacy was first verified (research R-08). Cites data-model.md SyncRecord.counts,
 * SyncRecord.source, FeedSettings.lastPull, FeedSettings.enabled, Import.status, Import.outcome.
 */
export type FreshnessState = 'fresh' | 'out_of_date' | 'never_updated_since_verified' | 'not_verified';

export interface FreshnessView {
  state: FreshnessState;
  referenceTime: string | null;
  source: SyncSource | null;
  staleAfterHours: number;
  text: string;
}

export interface DashboardView {
  pharmacyId: string;
  verificationStatus: Pharmacy['verificationStatus'];
  freshness: FreshnessView;
  feed: FeedStateView;
  latestCsvImport: ImportSummaryView | null;
  latestFeedImport: ImportSummaryView | null;
  latestFailedCsvImport: ImportSummaryView | null;
  latestFailedFeedImport: ImportSummaryView | null;
}

export interface PreviewView {
  visibleToConsumers: boolean;
  notVisibleReason: string | null;
  lastSuccessfulUpdate: string | null;
  stale: boolean;
  verified: boolean;
  listings: ConsumerListing[];
  excluded: Array<{ catalogId: string; brandName: string; reason: string }>;
}

export interface DashboardDeps {
  scoped: PharmacyScopedAccess;
  data: PharmacyDataAccess;
  catalog: CatalogRepository;
  clock: Clock;
  config: AppConfig;
}

export class DashboardService {
  constructor(private readonly d: DashboardDeps) {}

  private async pharmacy(scope: PharmacyScope): Promise<Pharmacy> {
    const p = await this.d.scoped.getPharmacy(scope);
    if (!p) throw notFound();
    return p;
  }

  private async firstVerifiedAt(scope: PharmacyScope): Promise<Date | null> {
    let first: Date | null = null;
    for (const r of await this.d.scoped.listRequests(scope)) {
      if (r.status !== 'approved' || !r.decidedAt) continue;
      if (r.kind !== 'registration' && r.kind !== 'resubmission') continue;
      if (!first || r.decidedAt.getTime() < first.getTime()) first = r.decidedAt;
    }
    return first;
  }

  /** The pharmacy's reference time for freshness, with its source when it came from an update. */
  private async reference(scope: PharmacyScope, pharmacy: Pharmacy): Promise<{ time: Date | null; source: SyncSource | null; fromUpdate: boolean }> {
    const last = await this.d.data.latestCountingSync(scope);
    if (last) return { time: last.at, source: last.source, fromUpdate: true };
    if (pharmacy.verificationStatus === 'verified') return { time: await this.firstVerifiedAt(scope), source: null, fromUpdate: false };
    return { time: null, source: null, fromUpdate: false };
  }

  async dashboard(scope: PharmacyScope): Promise<DashboardView> {
    const pharmacy = await this.pharmacy(scope);
    const ref = await this.reference(scope, pharmacy);
    const now = this.d.clock.now();
    const stale = isStale(ref.time, now, this.d.config.staleHours);
    let state: FreshnessState;
    let text: string;
    if (ref.fromUpdate) {
      state = stale ? 'out_of_date' : 'fresh';
      text = stale ? `Out of date: your data was last updated more than ${this.d.config.staleHours} hours ago. Consumers see your listings labeled as likely out of date.` : `Fresh: your data was updated within the last ${this.d.config.staleHours} hours.`;
    } else if (ref.time) {
      state = stale ? 'out_of_date' : 'never_updated_since_verified';
      text = stale
        ? `Out of date: your data has not been updated since your pharmacy was verified, more than ${this.d.config.staleHours} hours ago.`
        : 'No update yet since your pharmacy was verified. Update your data within 24 hours of verification to keep it fresh.';
    } else {
      state = 'not_verified';
      text = pharmacy.verificationStatus === 'verified' ? 'No update recorded yet.' : 'Your pharmacy is not verified, so consumers cannot see your listings yet. You can still manage your data.';
    }
    const [feed, latest] = await Promise.all([this.d.data.getFeedSettings(scope), this.d.data.latestImports(scope)]);
    const sum = (i: Parameters<typeof toImportSummary>[0] | null) => (i ? toImportSummary(i) : null);
    return {
      pharmacyId: pharmacy.id,
      verificationStatus: pharmacy.verificationStatus,
      freshness: { state, referenceTime: ref.time ? ref.time.toISOString() : null, source: ref.source, staleAfterHours: this.d.config.staleHours, text },
      feed: toFeedView(feed),
      latestCsvImport: sum(latest.csv.finished),
      latestFeedImport: sum(latest.feed.finished),
      latestFailedCsvImport: sum(latest.csv.failed),
      latestFailedFeedImport: sum(latest.feed.failed),
    };
  }

  async preview(scope: PharmacyScope): Promise<PreviewView> {
    const pharmacy = await this.pharmacy(scope);
    const ref = await this.reference(scope, pharmacy);
    const rows = await this.d.data.listListings(scope);
    const products = await this.d.catalog.getMany(rows.map((r) => r.catalogId));
    const listings: ConsumerListing[] = [];
    const excluded: PreviewView['excluded'] = [];
    for (const l of rows) {
      const p = products.get(l.catalogId);
      if (!p) continue;
      const c = toConsumerListing(l, p);
      if (c) listings.push(c);
      else excluded.push({ catalogId: p.catalogId, brandName: p.brandName, reason: 'This product is discontinued, so consumers do not see it.' });
    }
    const verified = pharmacy.verificationStatus === 'verified';
    const reason =
      pharmacy.verificationStatus === 'pending'
        ? 'Your pharmacy is waiting for an administrator to verify it, so consumers cannot see these listings yet.'
        : pharmacy.verificationStatus === 'rejected'
          ? 'Your registration was rejected, so consumers cannot see these listings. Correct your details and resubmit.'
          : null;
    return {
      visibleToConsumers: verified,
      notVisibleReason: reason,
      lastSuccessfulUpdate: ref.time ? ref.time.toISOString() : null,
      stale: isStale(ref.time, this.d.clock.now(), this.d.config.staleHours),
      verified,
      listings,
      excluded,
    };
  }
}
