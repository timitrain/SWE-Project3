import { describe, expect, it } from 'vitest';
import { limitPublic } from '@/interface/http/public-limits';
import { SlidingWindowRateLimiter } from '@/interface/http/rate-limiter';
import { defaultConfig } from '@/shared/config';
import { DemoClock } from '@/shared/clock';

const make = () => {
  const clock = new DemoClock(new Date('2026-12-01T12:00:00Z'));
  const limiter = new SlidingWindowRateLimiter(clock);
  return { clock, c: { limiter, config: defaultConfig } };
};
const req = (ip: string, body = '') => new Request('http://localhost/api/public/search', { method: 'POST', headers: { 'x-forwarded-for': ip }, body });

describe('public rate limit (FR-030)', () => {
  it('normal use is unaffected and the thirty-first search in a minute is refused with a wait time', () => {
    const { c } = make();
    for (let i = 0; i < 30; i++) limitPublic(req('1.1.1.1'), c, 'search');
    try {
      limitPublic(req('1.1.1.1'), c, 'search');
      throw new Error('should have thrown');
    } catch (e) {
      const err = e as { code?: string; retryAfterSeconds?: number; message: string };
      expect(err.code).toBe('rate_limited');
      expect(err.retryAfterSeconds).toBeGreaterThan(0);
      expect(err.retryAfterSeconds).toBeLessThanOrEqual(60);
      expect(err.message).toMatch(/Too many attempts/);
    }
  });

  it('counts groups separately and callers separately, whatever the request body holds', () => {
    const { c } = make();
    for (let i = 0; i < 30; i++) limitPublic(req('1.1.1.1', `lat=${i}`), c, 'search');
    expect(() => limitPublic(req('1.1.1.1', 'a different body'), c, 'search')).toThrow();
    expect(() => limitPublic(req('1.1.1.1'), c, 'other')).not.toThrow();
    expect(() => limitPublic(req('1.1.1.1'), c, 'directions')).not.toThrow();
    expect(() => limitPublic(req('2.2.2.2'), c, 'search')).not.toThrow();
  });

  it('the window recovers when the demo clock advances', () => {
    const { c, clock } = make();
    for (let i = 0; i < 30; i++) limitPublic(req('3.3.3.3'), c, 'search');
    expect(() => limitPublic(req('3.3.3.3'), c, 'search')).toThrow();
    clock.advanceMinutes(2);
    expect(() => limitPublic(req('3.3.3.3'), c, 'search')).not.toThrow();
  });

  it('uses the configured limits', () => {
    const { c } = make();
    const small = { limiter: c.limiter, config: { publicRateLimit: { windowSeconds: 60, search: 2, other: 2, directions: 2 } } };
    limitPublic(req('4.4.4.4'), small, 'other');
    limitPublic(req('4.4.4.4'), small, 'other');
    expect(() => limitPublic(req('4.4.4.4'), small, 'other')).toThrow();
  });
});
