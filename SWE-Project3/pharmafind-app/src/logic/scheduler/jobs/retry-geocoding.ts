import type { GeocodingAdapter } from '@/data/adapters/geocoding/port';
import type { UnscopedAccess } from '@/data/db/ports';
import { addMinutes, type Clock } from '@/shared/clock';
import type { AppConfig } from '@/shared/config';
import type { Logger } from '@/shared/logger';
import { callAdapter } from '@/shared/timeout';

/**
 * Retries address location for pharmacies that are "not yet confirmed" (plan T077, FR-011a, FR-011b):
 * a match confirms the location, "no match" marks it so staff are asked to correct the address, and an
 * unavailable service schedules another attempt. Uses data-model.md Pharmacy.locationStatus,
 * Pharmacy.locationRetryAt and Pharmacy.location.
 */
export interface RetryGeocodingDeps {
  unscoped: UnscopedAccess;
  geocoder: GeocodingAdapter;
  clock: Clock;
  config: AppConfig;
  logger: Logger;
}

export async function retryGeocoding(d: RetryGeocodingDeps): Promise<{ confirmed: number; noMatch: number; stillWaiting: number }> {
  const handle = d.unscoped.forActor('system:retry-geocoding');
  const now = d.clock.now();
  let confirmed = 0;
  let noMatch = 0;
  let stillWaiting = 0;
  for (const p of await handle.listPharmaciesNeedingLocation()) {
    if (p.locationRetryAt && p.locationRetryAt.getTime() > now.getTime()) {
      stillWaiting++;
      continue;
    }
    const r = await callAdapter('geocoding', 'geocode', () => d.geocoder.geocode(p.address), d.config.adapterTimeoutMs, d.logger);
    if (r.kind === 'ok') {
      await handle.updateLocation(p.id, { location: r.value, locationStatus: 'confirmed', locationRetryAt: null });
      confirmed++;
    } else if (r.kind === 'no_match') {
      await handle.updateLocation(p.id, { location: null, locationStatus: 'no_match', locationRetryAt: null });
      noMatch++;
    } else {
      await handle.updateLocation(p.id, { location: null, locationStatus: 'not_yet_confirmed', locationRetryAt: addMinutes(now, d.config.geocodeRetryMinutes) });
      stillWaiting++;
    }
  }
  return { confirmed, noMatch, stillWaiting };
}
