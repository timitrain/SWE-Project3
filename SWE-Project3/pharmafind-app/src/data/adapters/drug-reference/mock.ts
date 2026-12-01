import { ok, unavailable, type AdapterResult } from '@/shared/result';
import type { FaultInjector } from '../fault-injection';
import { REFERENCE_VERSIONS, type ReferenceVersion } from './fixtures';
import type { DrugReferenceAdapter, ReferenceProduct } from './port';

/**
 * Mock Drug Reference adapter (plan T005). Serves the fixture version chosen by the demo control; fault
 * modes `unavailable` and `slow` give `unavailable` results, never `no_match` (constitution Principle IV).
 * `setOverride` lets tests serve deliberately invalid content to prove the refresh rejects it.
 */
export class MockDrugReferenceAdapter implements DrugReferenceAdapter {
  private version: ReferenceVersion = 1;
  private override: unknown[] | null = null;

  constructor(private readonly faults: FaultInjector) {}

  setVersion(version: ReferenceVersion): void {
    this.version = version;
  }

  getVersion(): ReferenceVersion {
    return this.version;
  }

  /** Test helper: serve this raw list instead of a fixture version (may be invalid on purpose). */
  setOverride(products: unknown[] | null): void {
    this.override = products;
  }

  reset(): void {
    this.version = 1;
    this.override = null;
  }

  async fetchCatalog(): Promise<AdapterResult<{ products: ReferenceProduct[] }>> {
    try {
      await this.faults.apply('drug-reference');
    } catch {
      return unavailable('failure');
    }
    const source = (this.override ?? REFERENCE_VERSIONS[this.version]) as ReferenceProduct[];
    return ok({ products: structuredClone(source) });
  }
}
