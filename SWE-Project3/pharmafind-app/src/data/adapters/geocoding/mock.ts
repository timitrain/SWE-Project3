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
  // Feature 003: the two extra verified demo pharmacies (see seed.ts).
  { address: { line1: '88 Birch Ln', city: 'Lakeside', state: 'TX', postalCode: '75005' }, point: { lat: 32.8, lng: -96.77 } },
  { address: { line1: '600 Ridge Rd', city: 'Lakeside', state: 'TX', postalCode: '75006' }, point: { lat: 32.93, lng: -96.64 } },
];

/**
 * Feature 003 consumer test addresses: places a visitor can type in the demo. Three are inside the demo city
 * and one is far outside it (another city), so every search outcome can be shown.
 */
export const CONSUMER_TEST_ADDRESSES: Array<{ label: string; address: Address; point: GeoPoint }> = [
  { label: 'Inside the city, near Main Street', address: { line1: '12 Willow Ct', city: 'Lakeside', state: 'TX', postalCode: '75001' }, point: { lat: 32.812, lng: -96.786 } },
  { label: 'Inside the city, harbour side', address: { line1: '800 Bay St', city: 'Lakeside', state: 'TX', postalCode: '75004' }, point: { lat: 32.787, lng: -96.819 } },
  { label: 'Inside the city, north', address: { line1: '33 Park Ave', city: 'Lakeside', state: 'TX', postalCode: '75002' }, point: { lat: 32.828, lng: -96.769 } },
  { label: 'Far outside the covered area (another city)', address: { line1: '1 Congress Ave', city: 'Austin', state: 'TX', postalCode: '78701' }, point: { lat: 30.2747, lng: -97.7404 } },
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
    entries: Array<{ address: Address; point: GeoPoint }> = [...SEEDED_ADDRESSES, ...CONSUMER_TEST_ADDRESSES],
  ) {
    for (const e of entries) this.table.set(key(e.address), e.point);
  }

  /** The consumer test addresses, offered by the demo help (DEMO_MODE only). */
  knownAddresses(): Array<{ label: string; address: Address }> {
    return CONSUMER_TEST_ADDRESSES.map(({ label, address }) => ({ label, address: { ...address } }));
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
