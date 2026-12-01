import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Route-guard coverage (plan T099): every staff or admin API route must call a session guard
 * (requireSession, requireRole or requireStaff). Auth, public, cron and demo routes are exempt because
 * they have their own protection (none needed, secret, or demo-mode gate).
 */
const apiRoot = path.resolve(__dirname, '../../src/app/api');

function routes(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...routes(full));
    else if (e.name === 'route.ts') out.push(full);
  }
  return out;
}

describe('architecture: route guards', () => {
  const all = routes(apiRoot).map((f) => ({ file: f, rel: path.relative(apiRoot, f).replace(/\\/g, '/') }));
  const exempt = /^(auth|public|cron|demo)\//;

  it('finds the protected routes', () => {
    expect(all.filter((r) => !exempt.test(r.rel)).length).toBeGreaterThanOrEqual(7);
  });

  it.each(all.filter((r) => !exempt.test(r.rel)).map((r) => [r.rel, r.file]))('%s calls a session guard', (_rel, file) => {
    const text = fs.readFileSync(file as string, 'utf8');
    expect(text).toMatch(/guards\.(requireSession|requireRole|requireStaff)\(/);
  });

  it('demo routes are gated by demo mode and cron routes by the cron secret', () => {
    for (const r of all.filter((x) => x.rel.startsWith('demo/'))) expect(fs.readFileSync(r.file, 'utf8')).toMatch(/assertDemoMode\(/);
    for (const r of all.filter((x) => x.rel.startsWith('cron/'))) expect(fs.readFileSync(r.file, 'utf8')).toMatch(/assertCronSecret\(/);
  });

  it('feature 002 staff routes never take a pharmacy ID from the path, query or body (FR-026)', () => {
    const scoped = all.filter((r) => /^(catalog|pharmacy\/(listings|dashboard|preview|feed|imports))/.test(r.rel));
    expect(scoped.length).toBeGreaterThanOrEqual(9);
    for (const r of scoped) {
      const text = fs.readFileSync(r.file, 'utf8');
      expect(text, r.rel).toMatch(/guards\.requireStaff\(/);
      expect(text, r.rel).not.toMatch(/pharmacyId/);
      expect(r.rel, r.rel).not.toMatch(/\[pharmacyId\]/);
    }
  });

  it('the removed processing job and per-import file download routes do not exist (FR-008a, FR-009)', () => {
    expect(all.some((r) => /imports\/\[importId\]\/file/.test(r.rel))).toBe(false);
    expect(all.some((r) => /imports\/route\.ts$/.test(r.rel) && /after\(/.test(fs.readFileSync(r.file, 'utf8')))).toBe(false);
  });
});
