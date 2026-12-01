import { describe, expect, it } from 'vitest';
import { MockEmailAdapter } from '@/data/adapters/email/mock';
import { FaultInjector } from '@/data/adapters/fault-injection';
import { MockGeocodingAdapter } from '@/data/adapters/geocoding/mock';
import { MockLicenseCheckAdapter } from '@/data/adapters/license-check/mock';
import { DemoClock } from '@/shared/clock';
import { RandomIdGenerator } from '@/shared/ids';
import { callAdapter } from '@/shared/timeout';

const clock = new DemoClock(new Date('2026-11-29T12:00:00Z'));
const ids = new RandomIdGenerator();

describe('mock Email adapter', () => {
  it('records messages and fails in unavailable mode', async () => {
    const faults = new FaultInjector(50);
    const email = new MockEmailAdapter(faults, clock, ids);
    const msg = { to: 'a@b.co', subject: 's', body: 'b', kind: 'rejection' as const };
    expect((await email.sendEmail(msg)).kind).toBe('ok');
    expect(email.mailbox()).toHaveLength(1);
    faults.set('email', 'unavailable');
    expect((await email.sendEmail(msg)).kind).toBe('unavailable');
    expect(email.mailbox()).toHaveLength(1);
    faults.set('email', 'none');
    expect((await email.sendEmail(msg)).kind).toBe('ok');
  });
  it('slow mode is cut off by the adapter timeout', async () => {
    const faults = new FaultInjector(500);
    const email = new MockEmailAdapter(faults, clock, ids);
    faults.set('email', 'slow');
    const r = await callAdapter('email', 'sendEmail', () => email.sendEmail({ to: 'a@b.co', subject: 's', body: 'b', kind: 'rejection' }), 30);
    expect(r).toEqual({ kind: 'unavailable', reason: 'timeout' });
  });
});

describe('mock License Check adapter', () => {
  it('found, not found (negative answer) and unavailable are distinct', async () => {
    const faults = new FaultInjector();
    const lic = new MockLicenseCheckAdapter(faults);
    expect((await lic.checkLicense(' ph-tx-100234 ')).kind).toBe('ok');
    expect((await lic.checkLicense('PH-ZZ-000001')).kind).toBe('no_match');
    faults.set('license-check', 'unavailable');
    expect((await lic.checkLicense('PH-TX-100234')).kind).toBe('unavailable');
  });
});

describe('mock Geocoding adapter', () => {
  const known = { line1: '100 Main St', city: 'Lakeside', state: 'TX', postalCode: '75001' };
  it('matches a seeded address case-insensitively, rejects others, and is unavailable in fault mode', async () => {
    const faults = new FaultInjector();
    const geo = new MockGeocodingAdapter(faults);
    const hit = await geo.geocode({ ...known, line1: '  100 MAIN st ' });
    expect(hit.kind).toBe('ok');
    expect((await geo.geocode({ ...known, line1: '999 Missing Rd' })).kind).toBe('no_match');
    faults.set('geocoding', 'unavailable');
    expect((await geo.geocode(known)).kind).toBe('unavailable');
  });
});

describe('mock Drug Reference adapter (feature 002)', () => {
  it('serves the fixture for each version and keeps ids in the standard format', async () => {
    const { MockDrugReferenceAdapter } = await import('@/data/adapters/drug-reference/mock');
    const faults = new FaultInjector();
    const ref = new MockDrugReferenceAdapter(faults);
    const v1 = await ref.fetchCatalog();
    expect(v1.kind).toBe('ok');
    if (v1.kind === 'ok') {
      expect(v1.value.products.length).toBeGreaterThanOrEqual(40);
      expect(v1.value.products.every((p) => /^PF-\d{6}$/.test(p.catalogId))).toBe(true);
    }
    ref.setVersion(2);
    const v2 = await ref.fetchCatalog();
    ref.setVersion(3);
    const v3 = await ref.fetchCatalog();
    if (v1.kind === 'ok' && v2.kind === 'ok' && v3.kind === 'ok') {
      const ids = (r: typeof v1) => new Set(r.value.products.map((p) => p.catalogId));
      expect(ids(v2).has('PF-000221')).toBe(true);
      expect(ids(v1).has('PF-000221')).toBe(false);
      expect(ids(v2).has('PF-000110')).toBe(false);
      expect(ids(v3).size).toBeLessThan(ids(v2).size);
    }
  });

  it('is unavailable (never no_match) in unavailable and slow modes', async () => {
    const { MockDrugReferenceAdapter } = await import('@/data/adapters/drug-reference/mock');
    const faults = new FaultInjector(500);
    const ref = new MockDrugReferenceAdapter(faults);
    faults.set('drug-reference', 'unavailable');
    expect((await ref.fetchCatalog()).kind).toBe('unavailable');
    faults.set('drug-reference', 'slow');
    const r = await callAdapter('drug-reference', 'fetchCatalog', () => ref.fetchCatalog(), 30);
    expect(r).toEqual({ kind: 'unavailable', reason: 'timeout' });
  });
});

describe('mock POS Feed adapter (feature 002)', () => {
  const conn = (pharmacyId: string, address: string, credential: string | null = null) => ({ pharmacyId, address, credential });

  it('is one-to-many: each pharmacy gets its own pharmacy_id', async () => {
    const { MockPosFeedAdapter } = await import('@/data/adapters/pos-feed/mock');
    const feed = new MockPosFeedAdapter(new FaultInjector());
    const a = await feed.pullFeed(conn('ph_a', 'https://pos.demo/feeds/lakeside'));
    const b = await feed.pullFeed(conn('ph_b', 'https://pos.demo/feeds/lakeside'));
    expect(a.kind === 'ok' && a.value.content.split('\n')[1]?.endsWith(',ph_a')).toBe(true);
    expect(b.kind === 'ok' && b.value.content.split('\n')[1]?.endsWith(',ph_b')).toBe(true);
    expect(a.kind === 'ok' && a.value.content.startsWith('catalog_id,stock,price,pharmacy_id\n')).toBe(true);
  });

  it('separates a negative answer from unavailable, and never echoes the credential', async () => {
    const { MockPosFeedAdapter } = await import('@/data/adapters/pos-feed/mock');
    const faults = new FaultInjector();
    const feed = new MockPosFeedAdapter(faults);
    const secret = 'SECRET-KEY-1234';
    expect((await feed.testConnection(conn('p', 'https://pos.demo/feeds/lakeside', secret))).kind).toBe('ok');
    expect((await feed.testConnection(conn('p', 'https://pos.demo/feeds/refuses-key', secret))).kind).toBe('no_match');
    expect((await feed.testConnection(conn('p', 'https://pos.demo/feeds/unknown', secret))).kind).toBe('no_match');
    expect((await feed.testConnection(conn('p', 'https://pos.demo/feeds/never-answers'))).kind).toBe('unavailable');
    expect((await feed.testConnection(conn('p', 'https://example.com/other'))).kind).toBe('no_match');
    faults.set('pos-feed', 'unavailable');
    expect((await feed.testConnection(conn('p', 'https://pos.demo/feeds/lakeside'))).kind).toBe('unavailable');
    faults.set('pos-feed', 'none');
    for (const addr of ['lakeside', 'bad-rows', 'wrong-format']) {
      const r = await feed.pullFeed(conn('p', `https://pos.demo/feeds/${addr}`, secret));
      expect(JSON.stringify(r)).not.toContain(secret);
    }
  });

  it('special addresses return bad rows or a wrong header; slow mode is cut off by the timeout', async () => {
    const { MockPosFeedAdapter } = await import('@/data/adapters/pos-feed/mock');
    const faults = new FaultInjector(500);
    const feed = new MockPosFeedAdapter(faults);
    const bad = await feed.pullFeed(conn('p', 'https://pos.demo/feeds/bad-rows'));
    expect(bad.kind === 'ok' && bad.value.content).toContain('3.999');
    const wrong = await feed.pullFeed(conn('p', 'https://pos.demo/feeds/wrong-format'));
    expect(wrong.kind === 'ok' && wrong.value.content.startsWith('sku,qty,cost')).toBe(true);
    faults.set('pos-feed', 'slow');
    const r = await callAdapter('pos-feed', 'testConnection', () => feed.testConnection(conn('p', 'https://pos.demo/feeds/lakeside')), 30);
    expect(r).toEqual({ kind: 'unavailable', reason: 'timeout' });
  });
});
