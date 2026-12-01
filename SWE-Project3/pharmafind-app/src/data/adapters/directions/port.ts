import type { AdapterResult } from '@/shared/result';

/**
 * Directions adapter port (contracts/adapter-ports.md). Called only when the visitor asks for directions.
 * `ok` = a map link to open in the visitor's own maps app (no SDK, no embedded map); `no_match` = no route for
 * this travel mode (for example no transit option); `unavailable` = the service could not answer.
 */
export type TravelMode = 'driving' | 'walking' | 'transit';

export type RouteOrigin = { kind: 'coords'; lat: number; lng: number } | { kind: 'text'; text: string };

export interface RouteRequest {
  origin: RouteOrigin;
  /** The verified pharmacy, looked up server-side (never taken from the visitor's request). */
  destination: { lat: number; lng: number; label: string };
  mode: TravelMode;
}

export interface DirectionsAdapter {
  getRoute(r: RouteRequest): Promise<AdapterResult<{ url: string; mode: TravelMode }>>;
}
