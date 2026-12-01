import { describe, expect, it } from 'vitest';
import { FeedCredential } from '@/logic/feed/feed-credential';
import { toFeedView } from '@/logic/feed/feed-view';

const SECRET = 'test-feed-secret-0123456789abcdef0123456789';

describe('feed credential protection (FR-012a)', () => {
  it('round-trips and never stores the plain key', () => {
    const c = new FeedCredential(SECRET);
    const stored = c.encrypt('KEY-abcd-1234');
    expect(stored).not.toContain('KEY-abcd-1234');
    expect(Buffer.from(stored.replace(/\./g, ''), 'base64').toString('utf8')).not.toContain('KEY-abcd');
    expect(c.decrypt(stored)).toBe('KEY-abcd-1234');
  });

  it('uses a random IV per value', () => {
    const c = new FeedCredential(SECRET);
    expect(c.encrypt('same')).not.toBe(c.encrypt('same'));
  });

  it('detects tampering and a wrong secret', () => {
    const c = new FeedCredential(SECRET);
    const stored = c.encrypt('KEY-1234');
    const parts = stored.split('.');
    const flipped = Buffer.from(parts[2] ?? '', 'base64');
    flipped[0] = (flipped[0] ?? 0) ^ 0xff;
    expect(() => c.decrypt([parts[0], parts[1], flipped.toString('base64')].join('.'))).toThrow();
    expect(() => new FeedCredential('another-secret-0123456789abcdef0123456789').decrypt(stored)).toThrow();
    expect(() => c.decrypt('garbage')).toThrow();
  });

  it('returns only the last four characters for display and never the key in a serialized view', () => {
    const c = new FeedCredential(SECRET);
    expect(c.last4('KEY-abcd-1234')).toBe('1234');
    const view = toFeedView({
      pharmacyId: 'p', address: 'https://pos.demo/feeds/lakeside', intervalMinutes: 60, credentialCipher: c.encrypt('KEY-abcd-1234'), credentialLast4: '1234',
      enabled: true, lastTest: null, lastPull: null, nextPullAt: null, updatedAt: new Date(),
    });
    const text = JSON.stringify(view);
    expect(view.credentialHint).toBe('••••••••1234');
    expect(text).not.toContain('KEY-abcd');
    expect(text.toLowerCase()).not.toContain('cipher');
  });
});
