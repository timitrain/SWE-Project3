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
