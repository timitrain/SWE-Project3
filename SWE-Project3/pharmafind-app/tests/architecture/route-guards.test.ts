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

  it('feature 003 public routes need no login: they never call a guard or read cookies', () => {
    for (const r of all.filter((x) => x.rel.startsWith('public/'))) {
      const text = fs.readFileSync(r.file, 'utf8');
      expect(text, r.rel).not.toMatch(/guards\./);
      expect(text, r.rel).not.toMatch(/cookies\(|\.cookies|get\(['"]cookie['"]\)/i);
    }
  });

  it('the four public routes exist, each applies limitPublic and imports only the composition root (FR-032)', () => {
    const publicRoutes = all.filter((x) => x.rel.startsWith('public/')).map((x) => x.rel).sort();
    expect(publicRoutes).toEqual(['public/compare/route.ts', 'public/directions/route.ts', 'public/pharmacies/[pharmacyId]/route.ts', 'public/search/route.ts']);
    for (const r of all.filter((x) => x.rel.startsWith('public/'))) {
      const text = fs.readFileSync(r.file, 'utf8');
      expect(text, r.rel).toMatch(/limitPublic\(req, c, '(search|other|directions)'\)/);
      expect(text, r.rel).not.toMatch(/from '@\/(data|logic)\//);
      expect(text, r.rel).toMatch(/export const POST/);
      expect(text, r.rel).not.toMatch(/export const (GET|PUT|PATCH|DELETE)/);
    }
  });

  it('the interim list route is gone and no route offers buying, ordering or reserving (FR-032)', () => {
    expect(all.some((r) => r.rel === 'public/pharmacies/route.ts')).toBe(false);
    expect(all.some((r) => /(purchase|order|reserve|checkout|cart|payment)/i.test(r.rel))).toBe(false);
  });
});
