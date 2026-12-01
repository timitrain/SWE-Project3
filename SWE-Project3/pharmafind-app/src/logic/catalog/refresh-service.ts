import { z } from 'zod';
import type { DrugReferenceAdapter } from '@/data/adapters/drug-reference/port';
import type { CatalogRepository } from '@/data/db/ports';
import type { RefreshFailureKind } from '@/data/db/entities';
import type { AppConfig } from '@/shared/config';
import type { Clock } from '@/shared/clock';
import type { IdGenerator } from '@/shared/ids';
import type { Logger } from '@/shared/logger';
import { callAdapter } from '@/shared/timeout';

/**
 * Nightly catalog refresh (FR-030 to FR-032, research R-04). The whole response is validated first and
 * applied in ONE atomic repository call, so a failed or invalid refresh can never half-apply or remove
 * products. Cites data-model.md CatalogProduct.catalogId, CatalogProduct.brandName, CatalogProduct.genericName,
 * CatalogProduct.dosageForm, CatalogProduct.strength, CatalogProduct.packSize, CatalogProduct.prescriptionOnly,
 * CatalogProduct.generalInfo, CatalogProduct.status, CatalogProduct.refreshedAt, CatalogRefresh.outcome,
 * CatalogRefresh.failureKind.
 */
const MAX_PRODUCTS = 50_000;

const productSchema = z
  .object({
    catalogId: z.string().regex(/^PF-[0-9]{6}$/),
    brandName: z.string().min(1).max(120),
    genericName: z.string().min(1).max(120),
    dosageForm: z.string().min(1).max(60),
    strength: z.string().min(1).max(60),
    packSize: z.string().min(1).max(60),
    prescriptionOnly: z.boolean(),
    generalInfo: z.string().max(2000),
  })
  .strict();

export const referenceSchema = z
  .array(productSchema)
  .min(1)
  .max(MAX_PRODUCTS)
  .refine((rows) => new Set(rows.map((r) => r.catalogId)).size === rows.length, { message: 'duplicate catalog IDs' });

export interface RefreshSummary extends Record<string, unknown> {
  outcome: 'succeeded' | 'failed';
  failureKind: RefreshFailureKind | null;
  failed: boolean;
  added: number;
  updated: number;
  discontinued: number;
}

export interface RefreshDeps {
  adapter: DrugReferenceAdapter;
  catalog: CatalogRepository;
  clock: Clock;
  ids: IdGenerator;
  config: AppConfig;
  logger: Logger;
}

export class RefreshService {
  constructor(private readonly d: RefreshDeps) {}

  async run(): Promise<RefreshSummary> {
    const startedAt = this.d.clock.now();
    const id = this.d.ids.next('ref');
    const result = await callAdapter('drug-reference', 'fetchCatalog', () => this.d.adapter.fetchCatalog(), this.d.config.adapterTimeoutMs, this.d.logger);
    if (result.kind !== 'ok') return this.fail(id, startedAt, 'unavailable');
    const parsed = referenceSchema.safeParse(result.value.products);
    if (!parsed.success) {
      this.d.logger.warn('catalog_refresh_invalid_data', { issues: parsed.error.issues.length });
      return this.fail(id, startedAt, 'invalid_data');
    }
    const row = await this.d.catalog.applyRefresh(parsed.data, { id, startedAt, finishedAt: this.d.clock.now() });
    return { outcome: 'succeeded', failureKind: null, failed: false, added: row.added, updated: row.updated, discontinued: row.discontinued };
  }

  private async fail(id: string, startedAt: Date, failureKind: RefreshFailureKind): Promise<RefreshSummary> {
    await this.d.catalog.recordFailedRefresh({ id, startedAt, finishedAt: this.d.clock.now(), failureKind });
    return { outcome: 'failed', failureKind, failed: true, added: 0, updated: 0, discontinued: 0 };
  }
}
