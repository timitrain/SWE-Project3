import { describe, expect, it } from 'vitest';
import { DemoClock, addHours, addMinutes } from '@/shared/clock';
import { createMemoryLogger } from '@/shared/logger';
import { ok } from '@/shared/result';
import { callAdapter } from '@/shared/timeout';

describe('demo clock', () => {
  it('advances and can be pinned', () => {
    const c = new DemoClock(new Date('2026-01-01T00:00:00Z'));
    c.advanceMinutes(90);
    expect(c.now().toISOString()).toBe('2026-01-01T01:30:00.000Z');
    c.setTo(new Date('2026-06-01T00:00:00Z'));
    expect(c.now().toISOString()).toBe('2026-06-01T00:00:00.000Z');
    expect(addMinutes(c.now(), 15).toISOString()).toBe('2026-06-01T00:15:00.000Z');
    expect(addHours(c.now(), 24).toISOString()).toBe('2026-06-02T00:00:00.000Z');
  });
});

describe('logger redaction (FR-009, research R-15)', () => {
  it('redacts passwords, codes, tokens and bodies by key and scrubs six-digit codes in text', () => {
    const { logger, lines } = createMemoryLogger();
    logger.info('test', {
      password: 'Secret-1!',
      newPassword: 'Secret-2!',
      code: '123456',
      token: 'abc.def.ghi',
      body: 'Your code is 123456',
      note: 'user typed 654321 here',
      header: 'Bearer abcdef',
      nested: { cookie: 'pf_session=xyz', ok: 'fine' },
    });
    const all = lines.join('\n');
    for (const secret of ['Secret-1!', 'Secret-2!', '123456', '654321', 'abc.def.ghi', 'pf_session=xyz', 'abcdef']) {
      expect(all).not.toContain(secret);
    }
    expect(all).toContain('fine');
  });
});

describe('callAdapter / withTimeout (constitution Principle IV)', () => {
  it('passes ok results through', async () => {
    expect(await callAdapter('x', 'op', async () => ok(1), 100)).toEqual({ kind: 'ok', value: 1 });
  });
  it('turns a timeout into unavailable', async () => {
    const r = await callAdapter('x', 'op', () => new Promise(() => {}), 20);
    expect(r).toEqual({ kind: 'unavailable', reason: 'timeout' });
  });
  it('turns a thrown error into unavailable and logs only safe fields', async () => {
    const { logger, lines } = createMemoryLogger();
    const r = await callAdapter('email', 'sendEmail', async () => { throw new Error('boom secret'); }, 100, logger);
    expect(r.kind).toBe('unavailable');
    expect(lines.join('')).toContain('adapter_unavailable');
    expect(lines.join('')).not.toContain('boom secret');
  });
  it('does not turn no_match into unavailable', async () => {
    const r = await callAdapter('x', 'op', async () => ({ kind: 'no_match' as const }), 100);
    expect(r.kind).toBe('no_match');
  });
});
