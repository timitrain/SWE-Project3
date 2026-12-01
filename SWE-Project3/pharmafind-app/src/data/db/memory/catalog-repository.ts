import type { CatalogProduct, CatalogRefresh } from '../entities';
import type { CatalogPage, CatalogRepository } from '../ports';
import { clone, type MemoryStore } from './store';

const REFRESH_HISTORY = 30;

type Incoming = Omit<CatalogProduct, 'status' | 'refreshedAt'>;

const sameProduct = (a: Incoming, b: CatalogProduct): boolean =>
  a.brandName === b.brandName &&
  a.genericName === b.genericName &&
  a.dosageForm === b.dosageForm &&
  a.strength === b.strength &&
  a.packSize === b.packSize &&
  a.prescriptionOnly === b.prescriptionOnly &&
  a.generalInfo === b.generalInfo;

/**
 * In-memory product catalog (data-model.md CatalogProduct.status, CatalogProduct.refreshedAt,
 * CatalogRefresh.outcome, CatalogRefresh.failureKind). The refresh is one synchronous step, so it is atomic:
 * products are added, updated, marked discontinued (never deleted) or reactivated together with the refresh row.
 */
export class MemoryCatalogRepository implements CatalogRepository {
  constructor(private readonly store: MemoryStore) {}

  async search(q: string, cursor: string | null, limit: number): Promise<CatalogPage> {
    const needle = q.trim().toLowerCase();
    const rows = [...this.store.catalog.values()]
      .filter(
        (p) =>
          needle === '' ||
          p.catalogId.toLowerCase() === needle ||
          p.brandName.toLowerCase().includes(needle) ||
          p.genericName.toLowerCase().includes(needle),
      )
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        return a.brandName.localeCompare(b.brandName) || a.genericName.localeCompare(b.genericName) || a.catalogId.localeCompare(b.catalogId);
      });
    const start = cursor ? Math.max(0, Number.parseInt(cursor, 10) || 0) : 0;
    const items = rows.slice(start, start + limit).map(clone);
    const next = start + limit < rows.length ? String(start + limit) : null;
    return { items, next };
  }

  async get(catalogId: string): Promise<CatalogProduct | null> {
    const p = this.store.catalog.get(catalogId);
    return p ? clone(p) : null;
  }

  async matchByNamePrefix(term: string): Promise<CatalogProduct[]> {
    const needle = term.trim().toLowerCase();
    if (needle === '') return [];
    return [...this.store.catalog.values()]
      .filter((p) => p.status === 'active' && (p.brandName.toLowerCase().startsWith(needle) || p.genericName.toLowerCase().startsWith(needle)))
      .sort((a, b) => a.brandName.localeCompare(b.brandName) || a.catalogId.localeCompare(b.catalogId))
      .map(clone);
  }

  async getMany(catalogIds: string[]): Promise<Map<string, CatalogProduct>> {
    const out = new Map<string, CatalogProduct>();
    for (const id of catalogIds) {
      const p = this.store.catalog.get(id);
      if (p) out.set(id, clone(p));
    }
    return out;
  }

  async applyRefresh(
    products: Incoming[],
    run: Omit<CatalogRefresh, 'added' | 'updated' | 'discontinued' | 'failureKind' | 'outcome'>,
  ): Promise<CatalogRefresh> {
    let added = 0;
    let updated = 0;
    let discontinued = 0;
    const seen = new Set<string>();
    for (const incoming of products) {
      seen.add(incoming.catalogId);
      const existing = this.store.catalog.get(incoming.catalogId);
      if (!existing) {
        added++;
        this.store.catalog.set(incoming.catalogId, { ...clone(incoming), status: 'active', refreshedAt: run.finishedAt });
      } else if (!sameProduct(incoming, existing) || existing.status !== 'active') {
        updated++;
        this.store.catalog.set(incoming.catalogId, { ...clone(incoming), status: 'active', refreshedAt: run.finishedAt });
      } else {
        this.store.catalog.set(incoming.catalogId, { ...existing, refreshedAt: run.finishedAt });
      }
    }
    for (const [id, existing] of this.store.catalog) {
      if (!seen.has(id) && existing.status === 'active') {
        discontinued++;
        this.store.catalog.set(id, { ...existing, status: 'discontinued', refreshedAt: run.finishedAt });
      }
    }
    const row: CatalogRefresh = { ...run, outcome: 'succeeded', added, updated, discontinued, failureKind: null };
    this.push(row);
    return clone(row);
  }

  async recordFailedRefresh(
    run: Omit<CatalogRefresh, 'added' | 'updated' | 'discontinued' | 'outcome'> & { failureKind: NonNullable<CatalogRefresh['failureKind']> },
  ): Promise<CatalogRefresh> {
    const row: CatalogRefresh = { ...run, outcome: 'failed', added: 0, updated: 0, discontinued: 0 };
    this.push(row);
    return clone(row);
  }

  async latestRefresh(): Promise<CatalogRefresh | null> {
    const last = this.store.catalogRefreshes[this.store.catalogRefreshes.length - 1];
    return last ? clone(last) : null;
  }

  private push(row: CatalogRefresh): void {
    this.store.catalogRefreshes.push(clone(row));
    if (this.store.catalogRefreshes.length > REFRESH_HISTORY) {
      this.store.catalogRefreshes.splice(0, this.store.catalogRefreshes.length - REFRESH_HISTORY);
    }
  }
}
