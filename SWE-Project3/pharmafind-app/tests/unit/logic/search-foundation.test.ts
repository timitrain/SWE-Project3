import { describe, expect, it } from 'vitest';
import type { CatalogProduct } from '@/data/db/entities';
import { accessibilityView, freshnessView, prescriptionLabel, referenceTime, toResultLine } from '@/logic/listings/consumer-view';
import { distanceMiles, distanceText, isFarFromRegion } from '@/logic/search/geo';
import { normalizeTerm, validateTerm } from '@/logic/search/search-term';
import { defaultConfig } from '@/shared/config';

describe('distance helpers (FR-007)', () => {
  it('computes straight-line miles close to known values and is symmetric', () => {
    const main = { lat: 32.8101, lng: -96.7902 };
    const oak = { lat: 32.8156, lng: -96.7811 };
    const d = distanceMiles(main, oak);
    expect(d).toBeGreaterThan(0.5);
    expect(d).toBeLessThan(0.8);
    expect(distanceMiles(oak, main)).toBeCloseTo(d, 10);
    // one degree of latitude is about 69 miles
    expect(distanceMiles({ lat: 30, lng: -97 }, { lat: 31, lng: -97 })).toBeGreaterThan(68.5);
    expect(distanceMiles({ lat: 30, lng: -97 }, { lat: 31, lng: -97 })).toBeLessThan(69.5);
    expect(distanceMiles(main, main)).toBe(0);
  });

  it('orders points by distance', () => {
    const o = { lat: 32.81, lng: -96.78 };
    const near = distanceMiles(o, { lat: 32.82, lng: -96.78 });
    const far = distanceMiles(o, { lat: 32.9, lng: -96.78 });
    expect(near).toBeLessThan(far);
  });

  it('prints one decimal', () => {
    expect(distanceText(1.24)).toBe('1.2 miles');
    expect(distanceText(1.26)).toBe('1.3 miles');
    expect(distanceText(0)).toBe('0.0 miles');
    expect(distanceText(1)).toBe('1.0 mile');
    expect(distanceText(12.04)).toBe('12.0 miles');
  });

  it('knows when an origin is far outside the covered region', () => {
    expect(isFarFromRegion({ lat: 32.812, lng: -96.786 }, defaultConfig)).toBe(false);
    expect(isFarFromRegion({ lat: 30.2747, lng: -97.7404 }, defaultConfig)).toBe(true);
  });
});

describe('search term rules (FR-002, SearchRequest.term)', () => {
  const cfg = defaultConfig;
  it.each(['ibu', 'IBUPROFEN', 'B-12', 'vitamin d', 'cetirizine 10 mg', "Children's", 'Vit. D3 (1000 IU)', '5% cream', 'Aller/clear', 'ibu  profen', '  ibuprofen  '])('accepts %j', (raw) => {
    expect(() => validateTerm(raw, cfg)).not.toThrow();
  });

  it.each([
    ['', /cannot be empty/],
    ['   ', /cannot be empty/],
    ['a', /at least 2 characters/],
    ['x'.repeat(61), /too long/],
    ['!!!', /letters and numbers/],
    ['---', /letters and numbers/],
    ['..', /letters and numbers/],
    ['ab\u0000c', /letters and numbers/],
    ['ab\tcd\u0007', /letters and numbers/],
    ['<script>', /letters and numbers/],
    ['ibu;drop', /letters and numbers/],
  ])('refuses %j with a message that names the problem', (raw, message) => {
    try {
      validateTerm(raw, cfg);
      throw new Error('should have thrown');
    } catch (e) {
      const err = e as { code?: string; fields?: Record<string, string>; message: string };
      expect(err.code).toBe('validation');
      expect(err.fields?.term).toMatch(message);
    }
  });

  it('trims and collapses spaces, and accepts exactly the length bounds', () => {
    expect(normalizeTerm('  vitamin    d ')).toBe('vitamin d');
    expect(validateTerm('ab', cfg)).toBe('ab');
    expect(validateTerm('x'.repeat(60), cfg)).toHaveLength(60);
  });
});

describe('consumer-view helpers (FR-016 to FR-019)', () => {
  const product: CatalogProduct = {
    catalogId: 'PF-000101', brandName: 'Painease', genericName: 'ibuprofen', dosageForm: 'tablet', strength: '200 mg', packSize: '24 tablets',
    prescriptionOnly: false, generalInfo: 'x', status: 'active', refreshedAt: new Date(),
  };

  it('the one prescription label', () => {
    expect(prescriptionLabel(true)).toBe('Prescription only');
    expect(prescriptionLabel(false)).toBe('Available without a prescription');
  });

  it('a result line carries the exact presentation, "In stock" and a two-decimal price', () => {
    expect(toResultLine(product, 1250)).toEqual({
      catalogId: 'PF-000101', medicine: 'ibuprofen', brandName: 'Painease', genericName: 'ibuprofen', dosageForm: 'tablet', strength: '200 mg', packSize: '24 tablets',
      prescriptionOnly: false, prescriptionLabel: 'Available without a prescription', stockStatus: 'In stock', price: '12.50',
    });
    expect(toResultLine(product, 10).price).toBe('0.10');
    expect(toResultLine(product, 1999).price).toBe('19.99');
  });

  it('wheelchair access shows only reviewed yes or no; unknown or never reviewed shows no flag', () => {
    expect(accessibilityView('yes')).toEqual({ state: 'yes', text: 'Wheelchair accessible' });
    expect(accessibilityView('no')).toEqual({ state: 'no', text: 'Not wheelchair accessible' });
    expect(accessibilityView('unknown')).toEqual({ state: null, text: null });
    expect(accessibilityView(null)).toEqual({ state: null, text: null });
  });

  it('freshness: not stale at exactly 24 hours, stale just over, and no time at all is stale', () => {
    const now = new Date('2026-12-02T12:00:00Z');
    const exactly = new Date(now.getTime() - 24 * 3_600_000);
    const over = new Date(now.getTime() - 24 * 3_600_000 - 60_000);
    expect(freshnessView(exactly, now, 24)).toMatchObject({ stale: false, freshnessText: 'Last updated 2026-12-01 12:00 UTC' });
    expect(freshnessView(over, now, 24)).toMatchObject({ stale: true });
    expect(freshnessView(over, now, 24).freshnessText).toMatch(/^Likely out of date: last updated 2026-12-01 11:59 UTC$/);
    expect(freshnessView(null, now, 24)).toEqual({ lastUpdated: null, stale: true, freshnessText: 'No update recorded. Likely out of date.' });
  });

  it('the reference time is the latest counting update, else the first verification', () => {
    const a = new Date('2026-12-01T00:00:00Z');
    const b = new Date('2026-11-01T00:00:00Z');
    expect(referenceTime(a, b)).toBe(a);
    expect(referenceTime(null, b)).toBe(b);
    expect(referenceTime(null, null)).toBeNull();
  });
});
