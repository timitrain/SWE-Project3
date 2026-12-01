import type { CatalogProduct } from '@/data/db/entities';
import type { CatalogRepository } from '@/data/db/ports';
import { prescriptionLabel, type PrescriptionLabel } from '@/logic/listings/consumer-view';
import { catalogUnknown } from '@/shared/errors';

/** What staff see of a catalog product (read-only). Cites data-model.md CatalogProduct.status. */
export interface CatalogProductView {
  catalogId: string;
  brandName: string;
  genericName: string;
  dosageForm: string;
  strength: string;
  packSize: string;
  prescriptionOnly: boolean;
  /** The one shared label, built in L3 so screens never hard-code it. */
  prescriptionLabel: PrescriptionLabel;
  generalInfo: string;
  status: 'active' | 'discontinued';
}

export const toProductView = (p: CatalogProduct): CatalogProductView => ({
  catalogId: p.catalogId,
  brandName: p.brandName,
  genericName: p.genericName,
  dosageForm: p.dosageForm,
  strength: p.strength,
  packSize: p.packSize,
  prescriptionOnly: p.prescriptionOnly,
  prescriptionLabel: prescriptionLabel(p.prescriptionOnly),
  generalInfo: p.generalInfo,
  status: p.status,
});

const PAGE = 25;

/** Read-only catalog search for staff (FR-033). There is no write method: staff cannot change products. */
export class CatalogService {
  constructor(private readonly catalog: CatalogRepository) {}

  async search(q: string, cursor: string | null): Promise<{ items: CatalogProductView[]; next: string | null }> {
    const page = await this.catalog.search(q, cursor, PAGE);
    return { items: page.items.map(toProductView), next: page.next };
  }

  async get(catalogId: string): Promise<CatalogProductView> {
    const p = await this.catalog.get(catalogId);
    if (!p) throw catalogUnknown();
    return toProductView(p);
  }
}
