import type { Import, ImportSource, RejectionCode } from '@/data/db/entities';
import type { CatalogRepository, PharmacyScope } from '@/data/db/ports';
import type { AppConfig } from '@/shared/config';
import type { Clock } from '@/shared/clock';
import { readCsv } from './csv-format';
import type { ImportCommit } from './import-commit';
import { checkRows } from './row-validation';

/**
 * Feed Import (L3): the single entry for pharmacy stock and price data, from a CSV upload or an automatic
 * feed (constitution Principle I). Whole-file checks, then row checks, then one atomic commit, all inside the
 * caller's request. Nothing is ever corrected or translated; non-conforming data is rejected. Nothing is
 * stored in File Storage: the bytes are read and discarded. Cites data-model.md Import.source,
 * Import.status, Import.outcome, Import.fileName, Import.rejections, Import.countsAsUpdate,
 * Import.rowsAccepted, Import.rowsRejected, Import.pharmacyId, Import.startedAt, Import.finishedAt,
 * Import.sizeBytes, Import.totalRows.
 */
export type ImportOutcomeResult =
  | { kind: 'finished'; import: Import }
  | { kind: 'rejected'; import: Import }
  | { kind: 'failed'; import: Import };

export interface ImportInput {
  source: ImportSource;
  content: Uint8Array | string;
  fileName: string | null;
  /** Declared MIME type of an uploaded file, when the client sent one. */
  declaredType?: string | null;
}

const ALLOWED_TYPES = new Set(['text/csv', 'application/csv', 'application/vnd.ms-excel', 'text/plain', 'application/octet-stream', '']);

/** Display-safe file name: no path, no control characters, at most 120 characters. */
export function sanitizeFileName(name: string | null): string | null {
  if (name === null) return null;
  const base = name.split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[^A-Za-z0-9._ ()-]/g, '_').slice(0, 120);
  return cleaned === '' ? 'upload.csv' : cleaned;
}

export class FeedImportService {
  constructor(
    private readonly d: { catalog: CatalogRepository; commit: ImportCommit; clock: Clock; config: AppConfig },
  ) {}

  async importContent(scope: PharmacyScope, input: ImportInput): Promise<ImportOutcomeResult> {
    const startedAt = this.d.clock.now();
    const fileName = sanitizeFileName(input.fileName);
    const size = typeof input.content === 'string' ? new TextEncoder().encode(input.content).byteLength : input.content.byteLength;
    const base = { source: input.source, fileName, sizeBytes: size, startedAt };
    const rejectWhole = async (code: RejectionCode, reason: string, totalRows = 0): Promise<ImportOutcomeResult> => {
      const out = await this.d.commit.commit(scope, {
        ...base,
        sizeBytes: size,
        totalRows,
        accepted: [],
        rejections: [{ row: 0, field: 'file', code, reason }],
        wholeFileReason: reason,
      });
      return out.kind === 'finished' ? { kind: 'rejected', import: out.import } : out;
    };

    if (input.source === 'csv') {
      const typeOk = ALLOWED_TYPES.has((input.declaredType ?? '').split(';')[0]?.trim().toLowerCase() ?? '');
      if (!input.fileName || !/\.csv$/i.test(input.fileName) || !typeOk) {
        return rejectWhole('file_type', 'The file is not a CSV file. Upload a file whose name ends in .csv, in the Pharmafind standard format.');
      }
    }
    const read = readCsv(input.content, { maxBytes: this.d.config.maxCsvBytes, maxRows: this.d.config.maxCsvRows });
    if (!read.ok) return rejectWhole(read.rejection.code, read.rejection.reason);

    const pidCol = read.columns.pharmacy_id;
    if (pidCol !== null) {
      for (const r of read.rows) {
        const cell = r.cells[pidCol];
        if (cell !== undefined && r.cells.length === read.columnCount && cell !== scope.pharmacyId) {
          return rejectWhole('pharmacy_mismatch', `Row ${r.row} names a different pharmacy in the pharmacy_id column. The whole file was rejected and nothing was saved for any pharmacy.`, read.rows.length);
        }
      }
    }

    const ids = read.rows.map((r) => r.cells[read.columns.catalog_id] ?? '').filter((x) => x !== '');
    let result;
    try {
      const catalog = await this.d.catalog.getMany(ids);
      result = checkRows(read.rows, read.columns, read.columnCount, catalog);
    } catch {
      const failed = await this.d.commit.recordFailure(scope, { ...base, totalRows: read.rows.length });
      return { kind: 'failed', import: failed };
    }
    const out = await this.d.commit.commit(scope, {
      ...base,
      totalRows: read.rows.length,
      accepted: result.accepted,
      rejections: result.rejections,
    });
    return out.kind === 'finished' ? { kind: 'finished', import: out.import } : out;
  }
}
