import { describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';
import { createPasswordHasher } from '@/interface/access/password';
import { createSessionTokens } from '@/interface/access/session';
import { SlidingWindowRateLimiter } from '@/interface/http/rate-limiter';
import { DemoClock } from '@/shared/clock';

const hasher = createPasswordHasher({ N: 2 ** 10, r: 8, p: 1 });

describe('password hashing (data-model.md Account.passwordHash)', () => {
  it('verifies the right password and rejects the wrong one', async () => {
    const h = await hasher.hash('Right-Pass1!');
    expect(await hasher.verify('Right-Pass1!', h)).toBe(true);
    expect(await hasher.verify('Wrong-Pass1!', h)).toBe(false);
  });
  it('uses a different salt each time and never contains the password', async () => {
    const a = await hasher.hash('Right-Pass1!');
    const b = await hasher.hash('Right-Pass1!');
    expect(a).not.toBe(b);
    expect(a).not.toContain('Right-Pass1!');
    expect(a.startsWith('scrypt$1024$8$1$')).toBe(true);
  });
  it('rejects malformed stored hashes', async () => {
    expect(await hasher.verify('x', 'garbage')).toBe(false);
    expect(await hasher.verify('x', 'scrypt$a$b$c$d$e')).toBe(false);
  });
});

describe('session tokens (data-model.md Account.sessionVersion, Account.role)', () => {
  const secret = 'unit-test-secret-0123456789abcdef0123456789';
  const tokens = createSessionTokens(secret, 2);
  const now = new Date('2026-11-29T12:00:00Z');

  it('round-trips claims', async () => {
    const t = await tokens.sign({ accountId: 'acc_1', role: 'staff', sessionVersion: 3 }, now);
    expect(await tokens.verify(t, now)).toEqual({ accountId: 'acc_1', role: 'staff', sessionVersion: 3 });
  });
  it('rejects a tampered token', async () => {
    const t = await tokens.sign({ accountId: 'acc_1', role: 'staff', sessionVersion: 3 }, now);
    const bad = t.slice(0, -2) + (t.endsWith('aa') ? 'bb' : 'aa');
    expect(await tokens.verify(bad, now)).toBeNull();
  });
  it('rejects a token signed with another secret', async () => {
    const other = createSessionTokens('another-secret-0123456789abcdef0123456789', 2);
    const t = await other.sign({ accountId: 'acc_1', role: 'admin', sessionVersion: 1 }, now);
    expect(await tokens.verify(t, now)).toBeNull();
  });
  it('rejects an expired token', async () => {
    const t = await tokens.sign({ accountId: 'acc_1', role: 'staff', sessionVersion: 1 }, now);
    expect(await tokens.verify(t, new Date(now.getTime() + 2 * 3600_000 + 5_000))).toBeNull();
  });
  it('rejects tokens with an unknown role or no version', async () => {
    const key = new TextEncoder().encode(secret);
    const t = await new SignJWT({ role: 'root', sv: 1 }).setProtectedHeader({ alg: 'HS256' }).setSubject('x').setIssuedAt().setExpirationTime('1h').sign(key);
    expect(await tokens.verify(t, new Date())).toBeNull();
  });
});

describe('rate limiter (FR-006)', () => {
  it('allows up to the limit then throws with a Retry-After, and recovers after the window', () => {
    const clock = new DemoClock(new Date('2026-11-29T12:00:00Z'));
    const rl = new SlidingWindowRateLimiter(clock);
    for (let i = 0; i < 3; i++) rl.hit('k', 3, 60);
    try {
      rl.hit('k', 3, 60);
      expect.unreachable();
    } catch (e) {
      expect((e as { code: string }).code).toBe('rate_limited');
      expect((e as { retryAfterSeconds: number }).retryAfterSeconds).toBeGreaterThan(0);
    }
    rl.hit('other', 3, 60); // separate key unaffected
    clock.advanceMinutes(2);
    rl.hit('k', 3, 60);
  });
});
