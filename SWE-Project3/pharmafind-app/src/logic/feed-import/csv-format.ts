import type { RejectionCode } from '@/data/db/entities';

/**
 * The strict reader inside Feed Import (research R-02, contracts/csv-format.md). It splits a file into cell
 * text and checks the whole-file rules; it never trims, converts, fixes or translates anything. A file that
 * is not exactly in Pharmafind's standard format is rejected entirely. Only Feed Import imports this module.
 * Cites data-model.md Import.rejections and Import.fileName.
 */
export const REQUIRED_COLUMNS = ['catalog_id', 'stock', 'price'] as const;
export const OPTIONAL_COLUMNS = ['pharmacy_id'] as const;

export interface FileRejection {
  code: RejectionCode;
  reason: string;
}

export interface ColumnIndex {
  catalog_id: number;
  stock: number;
  price: number;
  pharmacy_id: number | null;
}

export interface CsvRow {
  /** 1 is the first data row. */
  row: number;
  cells: string[];
}

export type CsvReadResult =
  | { ok: true; columns: ColumnIndex; columnCount: number; rows: CsvRow[]; sizeBytes: number }
  | { ok: false; sizeBytes: number; rejection: FileRejection };

const reject = (sizeBytes: number, code: RejectionCode, reason: string): CsvReadResult => ({ ok: false, sizeBytes, rejection: { code, reason } });

export function readCsv(content: Uint8Array | string, limits: { maxBytes: number; maxRows: number }): CsvReadResult {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  const size = bytes.byteLength;
  if (size > limits.maxBytes) {
    return reject(size, 'file_too_large', `The file is larger than ${Math.floor(limits.maxBytes / (1024 * 1024))} MB. Nothing was saved. Split it into smaller files.`);
  }
  if (size === 0) return reject(size, 'file_empty', 'The file is empty. Nothing was saved.');
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return reject(size, 'header_invalid', 'The file starts with a byte-order mark. Save it as plain "CSV UTF-8" without a byte-order mark, or as "CSV (comma delimited)".');
  }
  if (bytes.includes(0)) return reject(size, 'file_unreadable', 'The file is not readable text (it contains binary data). Upload a plain CSV file.');
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return reject(size, 'file_unreadable', 'The file is not valid UTF-8 text. Save it as "CSV UTF-8" and upload it again.');
  }
  if (text.trim() === '') return reject(size, 'file_empty', 'The file is empty. Nothing was saved.');

  const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop(); // a final empty line is allowed
  const headerCells = (lines[0] ?? '').split(',');

  const seen = new Set<string>();
  const problems: string[] = [];
  for (const h of headerCells) {
    if (seen.has(h)) problems.push(`column "${h}" appears more than once`);
    seen.add(h);
    if (!(REQUIRED_COLUMNS as readonly string[]).includes(h) && !(OPTIONAL_COLUMNS as readonly string[]).includes(h)) {
      problems.push(`unknown column "${h}"`);
    }
  }
  for (const r of REQUIRED_COLUMNS) if (!seen.has(r)) problems.push(`missing column "${r}"`);
  if (problems.length > 0) {
    return reject(size, 'header_invalid', `The first line must name the columns exactly: catalog_id, stock, price (and optionally pharmacy_id). Problem: ${problems.join('; ')}.`);
  }

  const dataLines = lines.slice(1);
  if (dataLines.length === 0) return reject(size, 'file_empty', 'The file has a header but no product rows. Nothing was saved.');
  if (dataLines.length > limits.maxRows) {
    return reject(size, 'too_many_rows', `The file has ${dataLines.length} rows. The limit is ${limits.maxRows} rows per file. Nothing was saved.`);
  }
  const columns: ColumnIndex = {
    catalog_id: headerCells.indexOf('catalog_id'),
    stock: headerCells.indexOf('stock'),
    price: headerCells.indexOf('price'),
    pharmacy_id: headerCells.includes('pharmacy_id') ? headerCells.indexOf('pharmacy_id') : null,
  };
  const rows: CsvRow[] = dataLines.map((line, i) => ({ row: i + 1, cells: line.split(',') }));
  return { ok: true, columns, columnCount: headerCells.length, rows, sizeBytes: size };
}
