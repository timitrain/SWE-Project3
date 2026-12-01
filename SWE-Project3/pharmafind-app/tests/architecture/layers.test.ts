import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Layer rules as a test (plan T046, research R-01). Runs dependency-cruiser with .dependency-cruiser.cjs
 * and fails on any violation of the documented layer direction.
 */
const root = path.resolve(__dirname, '..', '..');

describe('architecture: layer dependency direction', () => {
  it('has no dependency-cruiser violations', () => {
    let output = '';
    try {
      output = execFileSync(process.execPath, [path.join(root, 'node_modules', 'dependency-cruiser', 'bin', 'dependency-cruiser.mjs'), '--config', '.dependency-cruiser.cjs', '--output-type', 'err', 'src'], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      const err = e as { stdout?: string; stderr?: string };
      output = `${err.stdout ?? ''}${err.stderr ?? ''}`;
      throw new Error(`Layer violations:\n${output}`);
    }
    expect(output).not.toMatch(/error/i);
  });
});

/** Extra isolation rules (plan T098): scope construction and raw repository access are tightly limited. */
import fs from 'node:fs';

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}
const rel = (f: string) => path.relative(root, f).replace(/\\/g, '/');

describe('architecture: isolation rules (constitution Principle II)', () => {
  const files = sourceFiles(path.join(root, 'src'));

  it('PharmacyScope is constructed only in guards.ts and the audited system-scope call (and defined in ports.ts)', () => {
    const offenders = files.filter((f) => /createPharmacyScope\s*\(/.test(fs.readFileSync(f, 'utf8'))).map(rel);
    expect(offenders.sort()).toEqual(['src/data/db/memory/unscoped-access.ts', 'src/data/db/ports.ts', 'src/interface/access/guards.ts'].sort());
  });

  it('only src/logic/search and src/logic/listings import the distance helpers (geo.ts)', () => {
    const offenders = files
      .filter((f) => !rel(f).startsWith('src/logic/search/') && !rel(f).startsWith('src/logic/listings/'))
      .filter((f) => /logic\/search\/geo['"]/.test(fs.readFileSync(f, 'utf8')))
      .map(rel);
    expect(offenders).toEqual([]);
  });

  it('only Feed Import imports the CSV reader', () => {
    const offenders = files
      .filter((f) => !rel(f).startsWith('src/logic/feed-import/'))
      .filter((f) => /feed-import\/csv-format/.test(fs.readFileSync(f, 'utf8')))
      .map(rel);
    expect(offenders).toEqual([]);
  });

  it('raw in-memory tables and repositories are imported only inside src/data/db and src/composition', () => {
    const offenders = files
      .filter((f) => !rel(f).startsWith('src/data/db/') && !rel(f).startsWith('src/composition/'))
      .filter((f) => /from\s+['"]@\/data\/db\/memory(\/|['"])/.test(fs.readFileSync(f, 'utf8')))
      .map(rel);
    expect(offenders).toEqual([]);
  });

  it('the seed and in-memory mocks are imported only by the composition root', () => {
    const offenders = files
      .filter((f) => !rel(f).startsWith('src/data/') && !rel(f).startsWith('src/composition/'))
      .filter((f) => /from\s+['"]@\/data\/(db\/seed|adapters\/[^'"]+\/mock|storage\/memory-storage)['"]/.test(fs.readFileSync(f, 'utf8')))
      .map(rel);
    expect(offenders).toEqual([]);
  });
});

/** Principle V: no floating-point handling of prices in price code (research R-03). */
describe('architecture: exact decimal pricing (constitution Principle V)', () => {
  const priceFiles = sourceFiles(path.join(root, 'src')).filter((f) => {
    const r = rel(f);
    // geo.ts holds distances in miles, not prices, so it is not price code
    return r === 'src/shared/money.ts' || r.startsWith('src/logic/feed-import/') || r.startsWith('src/logic/listings/') || (r.startsWith('src/logic/search/') && !r.endsWith('/geo.ts')) || r === 'src/interface/http/listing-schemas.ts';
  });

  it('price code has no parseFloat, toFixed, Math.round or Number() calls', () => {
    const offenders: string[] = [];
    for (const f of priceFiles) {
      const text = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      if (/\b(parseFloat|toFixed|Math\.round)\b|\bNumber\s*\(/.test(text)) offenders.push(rel(f));
    }
    expect(offenders).toEqual([]);
  });
});
