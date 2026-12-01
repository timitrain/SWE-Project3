import { noMatch, ok, unavailable, type AdapterResult } from '@/shared/result';
import type { FaultInjector } from '../fault-injection';
import type { DirectionsAdapter, RouteRequest, TravelMode } from './port';

const EARTH_MILES = 3958.8;

/** Straight-line miles. L4 cannot import src/logic, so the mock keeps its own small private copy. */
function miles(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Mock Directions adapter: builds a public map link with the platform URL class (no SDK, no key, no network
 * call). Driving and walking always work; transit has no route beyond `transitMaxMiles` when the origin has
 * coordinates. Fault modes `unavailable` and `slow` give `unavailable`, never `no_match` (Principle IV).
 */
export class MockDirectionsAdapter implements DirectionsAdapter {
  constructor(
    private readonly faults: FaultInjector,
    private readonly transitMaxMiles = 15,
  ) {}

  async getRoute(r: RouteRequest): Promise<AdapterResult<{ url: string; mode: TravelMode }>> {
    try {
      await this.faults.apply('directions');
    } catch {
      return unavailable('failure');
    }
    if (r.mode === 'transit' && r.origin.kind === 'coords' && miles(r.origin, r.destination) > this.transitMaxMiles) {
      return noMatch();
    }
    const url = new URL('https://www.google.com/maps/dir/');
    url.searchParams.set('api', '1');
    url.searchParams.set('origin', r.origin.kind === 'coords' ? `${r.origin.lat},${r.origin.lng}` : r.origin.text);
    url.searchParams.set('destination', `${r.destination.lat},${r.destination.lng}`);
    url.searchParams.set('travelmode', r.mode);
    return ok({ url: url.toString(), mode: r.mode });
  }
}
