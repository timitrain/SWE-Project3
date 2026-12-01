import type { DirectionsAdapter, RouteRequest, TravelMode } from '@/data/adapters/directions/port';
import type { VisibilityService } from '@/logic/pharmacy/visibility';
import type { AppConfig } from '@/shared/config';
import { pharmacyUnavailable } from '@/shared/errors';
import type { Logger } from '@/shared/logger';
import { callAdapter } from '@/shared/timeout';
import type { OriginInput } from './origin-resolver';

/**
 * Directions (US5, FR-027 to FR-029, research R-08). Called only from a directions request, never from search,
 * compare or details. The destination is always the verified pharmacy looked up here by ID: nothing about it comes
 * from the request. A failure is an ordinary outcome with the pharmacy address, not an error (Principle IV).
 * Cites data-model.md PharmacyGroup.address.
 */
export interface DirectionsRequest {
  pharmacyId: string;
  origin: OriginInput;
  mode?: TravelMode;
}

export interface DirectionsResponse {
  outcome: 'route' | 'service_unavailable' | 'mode_unavailable';
  mode: TravelMode;
  url: string | null;
  address: { line1: string; city: string; state: string; postalCode: string };
  message: string | null;
}

export interface DirectionsDeps {
  directions: DirectionsAdapter;
  visibility: VisibilityService;
  config: AppConfig;
  logger: Logger;
}

export class DirectionsService {
  constructor(private readonly d: DirectionsDeps) {}

  async directions(request: DirectionsRequest): Promise<DirectionsResponse> {
    const row = await this.d.visibility.pharmacy(request.pharmacyId);
    if (!row) throw pharmacyUnavailable();
    const mode: TravelMode = request.mode ?? 'driving';
    const address = { line1: row.address.line1, city: row.address.city, state: row.address.state, postalCode: row.address.postalCode };
    const where = `${address.line1}, ${address.city}, ${address.state} ${address.postalCode}`;
    const o = request.origin;
    const route: RouteRequest = {
      origin: o.kind === 'coords' ? { kind: 'coords', lat: o.lat, lng: o.lng } : { kind: 'text', text: `${o.address.line1}, ${o.address.city}, ${o.address.state} ${o.address.postalCode}` },
      destination: { lat: row.location.lat, lng: row.location.lng, label: row.name },
      mode,
    };
    const r = await callAdapter('directions', 'getRoute', () => this.d.directions.getRoute(route), this.d.config.adapterTimeoutMs, this.d.logger);
    if (r.kind === 'ok') return { outcome: 'route', mode: r.value.mode, url: r.value.url, address, message: null };
    if (r.kind === 'no_match') {
      return { outcome: 'mode_unavailable', mode, url: null, address, message: `That travel mode is not available for this trip. Try driving or walking. The pharmacy is at ${where}.` };
    }
    return { outcome: 'service_unavailable', mode, url: null, address, message: `Directions are unavailable right now. The pharmacy is at ${where}.` };
  }
}
