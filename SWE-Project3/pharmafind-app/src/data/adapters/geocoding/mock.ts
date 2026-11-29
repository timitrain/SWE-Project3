import type { Address, GeoPoint } from '@/data/db/entities';
import { noMatch, ok, unavailable, type AdapterResult } from '@/shared/result';
import type { FaultInjector } from '../fault-injection';
import type { GeocodingAdapter } from './port';

/** Seeded address table for one fictional city (demo). */
export const SEEDED_ADDRESSES: Array<{ address: Address; point: GeoPoint }> = [
  { address: { line1: '100 Main St', city: 'Lakeside', state: 'TX', postalCode: '75001' }, point: { lat: 32.8101, lng: -96.7902 } },
  { address: { line1: '250 Oak Ave', city: 'Lakeside', state: 'TX', postalCode: '75001' }, point: { lat: 32.8156, lng: -96.7811 } },
  { address: { line1: '42 Elm St', city: 'Lakeside', state: 'TX', postalCode: '75002' }, point: { lat: 32.8247, lng: -96.7703 } },
  { address: { line1: '900 Pine Rd', city: 'Lakeside', state: 'TX', postalCode: '75002' }, point: { lat: 32.8312, lng: -96.7599 } },
  { address: { line1: '15 River Rd', city: 'Lakeside', state: 'TX', postalCode: '75003' }, point: { lat: 32.7988, lng: -96.8014 } },
  { address: { line1: '320 Maple Dr', city: 'Lakeside', state: 'TX', postalCode: '75003' }, point: { lat: 32.7921, lng: -96.8107 } },
  { address: { line1: '77 Cedar Ln', city: 'Lakeside', state: 'TX', postalCode: '75004' }, point: { lat: 32.8405, lng: -96.7488 } },
  { address: { line1: '5 Harbor Way', city: 'Lakeside', state: 'TX', postalCode: '75004' }, point: { lat: 32.7853, lng: -96.8222 } },
];

const key = (a: Address) =>
  [a.line1, a.city, a.state, a.postalCode].map((p) => p.trim().toLowerCase().replace(/\s+/g, ' ')).join('|');

/**
 * Mock Geocoding adapter (plan T032). Trimmed, case-insensitive text comparison only: there is no
 * address normalization or translation layer (research R-14). Unknown addresses are `no_match`.
 */
export class MockGeocodingAdapter implements GeocodingAdapter {
  private readonly table = new Map<string, GeoPoint>();

  constructor(
    private readonly faults: FaultInjector,
    entries = SEEDED_ADDRESSES,
  ) {
    for (const e of entries) this.table.set(key(e.address), e.point);
  }

  async geocode(address: Address): Promise<AdapterResult<GeoPoint>> {
    try {
      await this.faults.apply('geocoding');
    } catch {
      return unavailable('failure');
    }
    const point = this.table.get(key(address));
    return point ? ok({ ...point }) : noMatch();
  }

  addAddress(address: Address, point: GeoPoint): void {
    this.table.set(key(address), point);
  }
}
