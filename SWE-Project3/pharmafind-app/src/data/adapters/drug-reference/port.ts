import type { AdapterResult } from '@/shared/result';

/**
 * Drug Reference adapter port (contracts/adapter-ports.md). Products already arrive in Pharmafind's
 * standard format with Pharmafind catalog IDs: there is no mapping or translation layer.
 */
export interface ReferenceProduct {
  catalogId: string;
  brandName: string;
  genericName: string;
  dosageForm: string;
  strength: string;
  packSize: string;
  prescriptionOnly: boolean;
  generalInfo: string;
}

export interface DrugReferenceAdapter {
  /** ok => the full reference catalog; unavailable => the service could not answer. Never `no_match`. */
  fetchCatalog(): Promise<AdapterResult<{ products: ReferenceProduct[] }>>;
}
