import type { AdapterResult } from '@/shared/result';

/**
 * License Check adapter port (contracts/adapter-ports.md):
 * ok => found in the registry; no_match => not found; unavailable => the registry could not answer.
 */
export interface LicenseCheckAdapter {
  checkLicense(licenseNumber: string): Promise<AdapterResult<{ registered: true }>>;
}
