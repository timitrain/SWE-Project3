import type { Clock } from '@/shared/clock';
import { notFound } from '@/shared/errors';
import type { IdGenerator } from '@/shared/ids';
import type { FeedSettings, Import, Listing, SyncRecord } from '../entities';
import type { CommitImportInput, LatestImports, PharmacyDataAccess, PharmacyScope, UpsertListingInput } from '../ports';
import { clone, type MemoryStore } from './store';

/**
 * Scoped access to feature 002 pharmacy-owned data (constitution Principle II). Every method uses only the
 * scope's pharmacy: rows of other pharmacies are indistinguishable from nonexistent ones. Each write is one
 * synchronous step, so it is atomic (research R-05, R-09). Cites data-model.md Listing.pharmacyId,
 * Listing.catalogId, Listing.stock, Listing.priceCents, Listing.updatedAt, SyncRecord.counts,
 * Import.status, FeedSettings.pharmacyId.
 *
 * No notification or alert rules live here (they are L3 business rules): this layer only persists.
 */
export class MemoryPharmacyDataAccess implements PharmacyDataAccess {
  constructor(
    private readonly store: MemoryStore,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  private own(scope: PharmacyScope): string {
    const p = this.store.pharmacies.get(scope.pharmacyId);
    if (!p || p.ownerAccountId !== scope.accountId) throw notFound('Pharmacy not found.');
    return p.id;
  }

  private listingFor(pharmacyId: string, catalogId: string): Listing | undefined {
    for (const l of this.store.listings.values()) {
      if (l.pharmacyId === pharmacyId && l.catalogId === catalogId) return l;
    }
    return undefined;
  }

  async listListings(scope: PharmacyScope): Promise<Listing[]> {
    const pid = this.own(scope);
    return [...this.store.listings.values()].filter((l) => l.pharmacyId === pid).sort((a, b) => a.catalogId.localeCompare(b.catalogId)).map(clone);
  }

  async getListing(scope: PharmacyScope, catalogId: string): Promise<Listing | null> {
    const pid = this.own(scope);
    const l = this.listingFor(pid, catalogId);
    return l ? clone(l) : null;
  }

  async upsertListing(scope: PharmacyScope, input: UpsertListingInput): Promise<{ listing: Listing; changed: boolean }> {
    const pid = this.own(scope);
    const existing = this.listingFor(pid, input.catalogId);
    const now = this.clock.now();
    if (existing && existing.stock === input.stock && existing.priceCents === input.priceCents) {
      return { listing: clone(existing), changed: false };
    }
    const listing: Listing = existing
      ? { ...existing, stock: input.stock, priceCents: input.priceCents, updatedAt: now }
      : { id: this.ids.next('lst'), pharmacyId: pid, catalogId: input.catalogId, stock: input.stock, priceCents: input.priceCents, updatedAt: now };
    this.store.listings.set(listing.id, listing);
    if (input.syncIfChanged) {
      if (input.syncIfChanged.pharmacyId !== pid) throw notFound('Pharmacy not found.');
      this.store.syncRecords.push(clone(input.syncIfChanged));
    }
    return { listing: clone(listing), changed: true };
  }

  async commitImport(scope: PharmacyScope, input: CommitImportInput): Promise<Import> {
    const pid = this.own(scope);
    if (input.import.pharmacyId !== pid || input.sync.pharmacyId !== pid) throw notFound('Pharmacy not found.');
    // Build every change first, then apply: nothing is written unless all steps can be built.
    const now = this.clock.now();
    const writes: Listing[] = input.rows.map((row) => {
      const existing = this.listingFor(pid, row.catalogId);
      if (existing && existing.stock === row.stock && existing.priceCents === row.priceCents) return existing;
      return existing
        ? { ...existing, stock: row.stock, priceCents: row.priceCents, updatedAt: now }
        : { id: this.ids.next('lst'), pharmacyId: pid, catalogId: row.catalogId, stock: row.stock, priceCents: row.priceCents, updatedAt: now };
    });
    const saved: Import = clone(input.import);
    // apply
    for (const l of writes) this.store.listings.set(l.id, l);
    this.dropImports(pid, saved.source, true);
    this.store.imports.set(saved.id, saved);
    this.store.syncRecords.push(clone(input.sync));
    return clone(saved);
  }

  async recordFailedImport(scope: PharmacyScope, failed: Import): Promise<Import> {
    const pid = this.own(scope);
    if (failed.pharmacyId !== pid) throw notFound('Pharmacy not found.');
    const saved: Import = clone(failed);
    this.dropImports(pid, saved.source, false);
    this.store.imports.set(saved.id, saved);
    return clone(saved);
  }

  /** Removes the previous import(s) of a source: failed ones always, finished ones only when replaced by a finished one. */
  private dropImports(pharmacyId: string, source: Import['source'], replacingFinished: boolean): void {
    for (const [id, imp] of this.store.imports) {
      if (imp.pharmacyId !== pharmacyId || imp.source !== source) continue;
      if (imp.status === 'failed' || replacingFinished) this.store.imports.delete(id);
    }
  }

  async latestImports(scope: PharmacyScope): Promise<LatestImports> {
    const pid = this.own(scope);
    const pick = (source: Import['source'], status: Import['status']): Import | null => {
      const rows = [...this.store.imports.values()].filter((i) => i.pharmacyId === pid && i.source === source && i.status === status);
      rows.sort((a, b) => b.finishedAt.getTime() - a.finishedAt.getTime());
      return rows[0] ? clone(rows[0]) : null;
    };
    return {
      csv: { finished: pick('csv', 'finished'), failed: pick('csv', 'failed') },
      feed: { finished: pick('feed', 'finished'), failed: pick('feed', 'failed') },
    };
  }

  async getImport(scope: PharmacyScope, importId: string): Promise<Import | null> {
    const pid = this.own(scope);
    const imp = this.store.imports.get(importId);
    return imp && imp.pharmacyId === pid ? clone(imp) : null;
  }

  async latestCountingSync(scope: PharmacyScope): Promise<SyncRecord | null> {
    const pid = this.own(scope);
    let best: SyncRecord | null = null;
    for (const r of this.store.syncRecords) {
      if (r.pharmacyId === pid && r.counts && (!best || r.at.getTime() >= best.at.getTime())) best = r;
    }
    return best ? clone(best) : null;
  }

  async recordSync(scope: PharmacyScope, record: SyncRecord): Promise<SyncRecord> {
    const pid = this.own(scope);
    if (record.pharmacyId !== pid) throw notFound('Pharmacy not found.');
    this.store.syncRecords.push(clone(record));
    return clone(record);
  }

  async getFeedSettings(scope: PharmacyScope): Promise<FeedSettings | null> {
    const pid = this.own(scope);
    const f = this.store.feeds.get(pid);
    return f ? clone(f) : null;
  }

  async saveFeedSettings(scope: PharmacyScope, settings: FeedSettings): Promise<FeedSettings> {
    const pid = this.own(scope);
    if (settings.pharmacyId !== pid) throw notFound('Pharmacy not found.');
    this.store.feeds.set(pid, clone(settings));
    return clone(settings);
  }
}
