import type { GeocodingAdapter } from '@/data/adapters/geocoding/port';
import type { GeoPoint } from '@/data/db/entities';
import type { AppConfig } from '@/shared/config';
import { addressNotFound, originRequired } from '@/shared/errors';
import type { Logger } from '@/shared/logger';
import { callAdapter } from '@/shared/timeout';

/**
 * Turns the visitor's origin into coordinates (FR-006 to FR-009, research R-06). Coordinates (current location)
 * are used as they are and the Geocoding adapter is never called. A typed address goes through the adapter:
 * found gives coordinates; not found is refused (never ranked from a wrong place); unavailable is reported as a
 * typed "unavailable" so the caller can still return results, alphabetically, with no distances (Principle IV).
 * Cites data-model.md SearchRequest.origin, SearchResponse.origin.
 */
export type OriginInput =
  | { kind: 'coords'; lat: number; lng: number }
  | { kind: 'address'; address: { line1: string; city: string; state: string; postalCode: string } };

export type ResolvedOrigin = { kind: 'resolved'; point: GeoPoint } | { kind: 'unavailable' };

export interface OriginDeps {
  geocoder: GeocodingAdapter;
  config: Pick<AppConfig, 'adapterTimeoutMs'>;
  logger: Logger;
}

export async function resolveOrigin(origin: OriginInput | undefined, d: OriginDeps): Promise<ResolvedOrigin> {
  if (!origin) throw originRequired();
  if (origin.kind === 'coords') return { kind: 'resolved', point: { lat: origin.lat, lng: origin.lng } };
  const r = await callAdapter('geocoding', 'geocode', () => d.geocoder.geocode(origin.address), d.config.adapterTimeoutMs, d.logger);
  if (r.kind === 'ok') return { kind: 'resolved', point: r.value };
  if (r.kind === 'no_match') throw addressNotFound();
  return { kind: 'unavailable' };
}
