import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/public/search/route';
import { addressOf, coordsOf, INSIDE, publicPost, searchBody } from '../helpers/public';
import { scopeOfStaff } from '../helpers/scenarios';
import { createTestContainer, installContainer } from '../helpers/test-container';

/** FR-010: the visitor's location and search words are not stored, not logged, not linked to the visitor. */
let c: Awaited<ReturnType<typeof createTestContainer>>;
let stdout: string[];
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
  stdout = [];
  vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string | Uint8Array) => {
    stdout.push(String(chunk));
    return true;
  }) as typeof process.stdout.write);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const post = (b: unknown, ip = '10.7.0.1') => publicPost(POST as never, '/api/public/search', b, { ip });
const snapshot = async (scope: Awaited<ReturnType<typeof scopeOfStaff>>) => ({
  audit: (await c.db.audit.list()).length,
  outbox: (await c.db.outbox.list()).length,
  jobs: (await c.db.jobs.list()).length,
  files: c.storage.count(),
  listings: JSON.stringify(await c.db.dataAccess.listListings(scope)),
  refresh: (await c.db.catalog.latestRefresh())?.id,
});

describe('the visitor location and search words (FR-010)', () => {
  it('never reach a log line, on success or on any failure path', async () => {
    await post(searchBody({ term: 'cetirizine', origin: coordsOf(INSIDE) }));
    await post(searchBody({ term: 'zzzzterm', origin: addressOf(INSIDE) }));
    await post(searchBody({ term: '!!!' })); // invalid term
    await post(searchBody({ origin: { kind: 'address', address: { line1: '1 Nowhere Pl', city: 'Lakeside', state: 'TX', postalCode: '75099' } } })); // not found
    c.faults.set('geocoding', 'unavailable');
    await post(searchBody({ origin: addressOf(INSIDE) })); // service down
    c.faults.set('geocoding', 'slow');
    await post(searchBody({ origin: addressOf(INSIDE) }));
    c.faults.set('geocoding', 'none');
    for (let i = 0; i < 31; i++) await post(searchBody(), '10.7.9.9'); // rate limited
    const logs = [...stdout, ...c.logLines].join('\n');
    for (const secret of ['32.812', '-96.786', '32.8120', 'Willow', 'Nowhere', 'cetirizine', 'zzzzterm', '75001', '75099']) {
      expect(logs, secret).not.toContain(secret);
    }
  });

  it('is not stored: no table or counter changes, no cookie is set', async () => {
    const scope = await scopeOfStaff(c, 'verifiedStaff'); // obtained once: getting a scope is itself an audited call
    const before = await snapshot(scope);
    const res = await post(searchBody({ origin: addressOf(INSIDE) }));
    await post(searchBody({ origin: coordsOf(INSIDE) }));
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(await snapshot(scope)).toEqual(before);
  });

  it('goes to the Geocoding service only as the typed address, never as coordinates', async () => {
    const spy = vi.spyOn(c.geocoder, 'geocode');
    await post(searchBody({ origin: coordsOf(INSIDE) }));
    expect(spy).not.toHaveBeenCalled();
    await post(searchBody({ origin: addressOf(INSIDE) }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0]).toEqual(INSIDE.address);
  });

  it('the rate limiter keys on the caller only: different locations from one caller share one limit', async () => {
    for (let i = 0; i < 15; i++) await post(searchBody({ origin: coordsOf(INSIDE) }), '10.7.8.8');
    for (let i = 0; i < 15; i++) await post(searchBody({ origin: addressOf(INSIDE) }), '10.7.8.8');
    expect((await post(searchBody(), '10.7.8.8')).status).toBe(429);
  });

  it('the browser client sends searches as POST bodies, never as a URL, and keeps nothing in browser storage', () => {
    const root = path.resolve(__dirname, '../../src/presentation/search');
    const files = fs.readdirSync(root).filter((f) => /\.tsx?$/.test(f));
    expect(files).toContain('public-api.ts');
    const text = files.map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
    expect(text).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
    expect(text).not.toMatch(/\/api\/public\/[a-z/]+\?/); // no query string on a public route
    expect(text).not.toMatch(/method:\s*'GET'/);
    // Each history entry adds only the view name to Next's own state (spread from history.state); no search data.
    const history = text.match(/pushState\(\{[^\n]*?, ''\)/g) ?? [];
    expect(history.length).toBeGreaterThan(0);
    for (const h of history) expect(h).toMatch(/view:\s*v\b/);
    expect(history.join('')).not.toMatch(/term|origin|lat|lng|address|results/);
  });
});
