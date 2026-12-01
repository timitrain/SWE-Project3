import { describe, expect, it } from 'vitest';
import { csvOf } from '../helpers/fixtures';
import { scopeOfStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

/** SC-002: every file up to the row limit shows its summary within one minute, processed inside its request. */
describe('import performance (SC-002)', () => {
  it.each([1_000, 10_000])('a %i-row file is checked and saved well inside one minute', async (rows) => {
    const c = await createTestContainer();
    const scope = await scopeOfStaff(c, 'verifiedStaff');
    const ids = (await c.db.catalog.search('', null, 100)).items.map((p) => p.catalogId);
    const lines: string[][] = [];
    for (let i = 0; i < rows; i++) lines.push([i < ids.length ? (ids[i] as string) : `PF-9${String(i).padStart(5, '0')}`, String(i % 90), '2.50']);
    const started = Date.now();
    const out = await c.feedImport.importContent(scope, { source: 'csv', content: csvOf(lines), fileName: 'big.csv', declaredType: 'text/csv' });
    const elapsed = Date.now() - started;
    expect(elapsed).toBeLessThan(60_000);
    expect(out.import).toMatchObject({ status: 'finished', totalRows: rows });
    expect(out.import.rowsAccepted + out.import.rowsRejected).toBe(rows);
    expect(out.import.rowsAccepted).toBeGreaterThanOrEqual(40);
  });
});
