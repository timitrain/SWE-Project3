import { describe, expect, it } from 'vitest';
import { readCsv } from '@/logic/feed-import/csv-format';

const limits = { maxBytes: 4 * 1024 * 1024, maxRows: 10_000 };
const enc = (s: string) => new TextEncoder().encode(s);

describe('CSV reader: whole-file rules (FR-005, contracts/csv-format.md)', () => {
  it('accepts the standard header in any order, with or without pharmacy_id, \\n or \\r\\n and a final empty line', () => {
    for (const text of ['catalog_id,stock,price\nPF-000101,1,1.00\n', 'price,stock,catalog_id\r\n1.00,1,PF-000101\r\n', 'catalog_id,stock,price,pharmacy_id\nPF-000101,1,1.00,ph_1']) {
      const r = readCsv(text, limits);
      expect(r.ok).toBe(true);
    }
    const r = readCsv('price,stock,catalog_id\r\n1.00,1,PF-000101\r\n', limits);
    expect(r.ok && r.columns).toEqual({ catalog_id: 2, stock: 1, price: 0, pharmacy_id: null });
  });

  it.each([
    ['empty file', '', 'file_empty'],
    ['whitespace only', '  \n \n', 'file_empty'],
    ['header only', 'catalog_id,stock,price\n', 'file_empty'],
    ['wrong header names', 'sku,qty,cost\nA,1,1\n', 'header_invalid'],
    ['missing column', 'catalog_id,stock\nPF-000101,1\n', 'header_invalid'],
    ['extra column', 'catalog_id,stock,price,color\nPF-000101,1,1.00,red\n', 'header_invalid'],
    ['repeated column', 'catalog_id,stock,price,price\nPF-000101,1,1.00,2.00\n', 'header_invalid'],
    ['upper-case header', 'CATALOG_ID,STOCK,PRICE\nPF-000101,1,1.00\n', 'header_invalid'],
    ['spaces in header', 'catalog_id, stock,price\nPF-000101,1,1.00\n', 'header_invalid'],
    ['quoted header', '"catalog_id",stock,price\nPF-000101,1,1.00\n', 'header_invalid'],
  ])('rejects %s', (_n, text, code) => {
    const r = readCsv(text, limits);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.rejection.code).toBe(code);
  });

  it('rejects a byte-order mark, binary data and invalid UTF-8', () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...enc('catalog_id,stock,price\nPF-000101,1,1.00\n')]);
    const a = readCsv(bom, limits);
    expect(!a.ok && a.rejection.code).toBe('header_invalid');
    expect(!a.ok && a.rejection.reason).toMatch(/byte-order mark/);
    const b = readCsv(new Uint8Array([0x4d, 0x5a, 0, 3, 0]), limits);
    expect(!b.ok && b.rejection.code).toBe('file_unreadable');
    const c = readCsv(new Uint8Array([0x63, 0xff, 0xfe, 0x61]), limits);
    expect(!c.ok && c.rejection.code).toBe('file_unreadable');
  });

  it('rejects a file over the size limit and one over the row limit', () => {
    const big = readCsv('catalog_id,stock,price\nPF-000101,1,1.00\n', { maxBytes: 10, maxRows: 10 });
    expect(!big.ok && big.rejection.code).toBe('file_too_large');
    const rows = Array.from({ length: 6 }, (_, i) => `PF-00010${i},1,1.00`).join('\n');
    const many = readCsv(`catalog_id,stock,price\n${rows}\n`, { maxBytes: 1000, maxRows: 5 });
    expect(!many.ok && many.rejection.code).toBe('too_many_rows');
    expect(!many.ok && many.rejection.reason).toContain('5 rows');
    const exact = readCsv(`catalog_id,stock,price\n${rows.split('\n').slice(0, 5).join('\n')}\n`, { maxBytes: 1000, maxRows: 5 });
    expect(exact.ok).toBe(true);
  });

  it('never trims or changes values; a comma or quote inside a value changes the cell count', () => {
    const r = readCsv('catalog_id,stock,price\n PF-000101 , 5 ,$1.00\nPF-000102,"1,5",1.00\n', limits);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.rows[0]?.cells).toEqual([' PF-000101 ', ' 5 ', '$1.00']);
      expect(r.rows[1]?.cells).toHaveLength(4);
      expect(r.rows[1]?.row).toBe(2);
    }
  });
});
