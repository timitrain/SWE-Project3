import type { Address, GeoPoint } from '@/data/db/entities';
import type { AdapterResult } from '@/shared/result';

/**
 * Geocoding adapter port (contracts/adapter-ports.md): ok => coordinates; no_match => the address
 * could not be matched; unavailable => the service could not answer.
 */
export interface GeocodingAdapter {
  geocode(address: Address): Promise<AdapterResult<GeoPoint>>;
}
