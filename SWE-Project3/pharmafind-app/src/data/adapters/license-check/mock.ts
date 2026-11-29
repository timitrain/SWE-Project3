import { noMatch, ok, unavailable, type AdapterResult } from '@/shared/result';
import type { FaultInjector } from '../fault-injection';
import type { LicenseCheckAdapter } from './port';

/** Seeded registry of license numbers (demo). Any other number is "not found". */
export const SEEDED_LICENSES = ['PH-TX-100234', 'PH-TX-100235', 'PH-TX-100236', 'PH-TX-100237', 'PH-TX-100238'];

/** Mock License Check adapter (plan T031). Comparison is trimmed and case-insensitive only. */
export class MockLicenseCheckAdapter implements LicenseCheckAdapter {
  private readonly registry: Set<string>;

  constructor(
    private readonly faults: FaultInjector,
    licenses: string[] = SEEDED_LICENSES,
  ) {
    this.registry = new Set(licenses.map((l) => l.trim().toUpperCase()));
  }

  async checkLicense(licenseNumber: string): Promise<AdapterResult<{ registered: true }>> {
    try {
      await this.faults.apply('license-check');
    } catch {
      return unavailable('failure');
    }
    return this.registry.has(licenseNumber.trim().toUpperCase()) ? ok({ registered: true }) : noMatch();
  }

  addLicense(licenseNumber: string): void {
    this.registry.add(licenseNumber.trim().toUpperCase());
  }
}
