import type { GeoPoint } from '@/data/db/entities';
import type { AppConfig } from '@/shared/config';

/**
 * Straight-line distance in miles (FR-007) and the covered-region check (research R-04). Coordinates are not
 * prices, so ordinary numbers are fine here. Cites data-model.md PharmacyGroup.distanceMiles,
 * PharmacyGroup.distanceText.
 */
const EARTH_MILES = 3958.8;

export function distanceMiles(a: GeoPoint, b: GeoPoint): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Miles rounded to one decimal, for display (a distance, never a price). */
export function roundMiles(miles: number): number {
  return Math.round(miles * 10) / 10;
}

/** "1.2 miles" (one decimal); "1.0 mile" for exactly one. */
export function distanceText(miles: number): string {
  const rounded = Math.round(miles * 10) / 10;
  return `${rounded.toFixed(1)} ${rounded === 1 ? 'mile' : 'miles'}`;
}

export function isFarFromRegion(point: GeoPoint, config: Pick<AppConfig, 'regionCenter' | 'regionRadiusMiles'>): boolean {
  return distanceMiles(point, config.regionCenter) > config.regionRadiusMiles;
}
