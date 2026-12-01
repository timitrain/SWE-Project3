import type { Import, ImportOutcome, ImportSource, RowRejection } from '@/data/db/entities';
import type { PharmacyDataAccess, PharmacyScope } from '@/data/db/ports';
import type { Clock } from '@/shared/clock';
import type { IdGenerator } from '@/shared/ids';
import type { Logger } from '@/shared/logger';
import type { AcceptedRow } from './row-validation';

/**
 * Saves a checked import in ONE atomic repository call: valid rows, the sync record and the import result
 * (FR-008b). If anything fails before that commit, no listing changes: a `failed` import is recorded with a
 * message saying so (FR-008c). Cites data-model.md Import.status, Import.outcome, Import.countsAsUpdate,
 * SyncRecord.counts, SyncRecord.importId.
 */
export type CommitOutcome = { kind: 'finished'; import: Import } | { kind: 'failed'; import: Import };

export interface CommitInput {
  source: ImportSource;
  fileName: string | null;
  sizeBytes: number;
  totalRows: number;
  accepted: AcceptedRow[];
  rejections: RowRejection[];
  startedAt: Date;
  /** For a whole-file rejection: the single file-level reason. */
  wholeFileReason?: string;
}

export interface CommitDeps {
  data: PharmacyDataAccess;
  clock: Clock;
  ids: IdGenerator;
  logger: Logger;
  afterCountingUpdate: (pharmacyId: string) => Promise<void>;
}

export const FAILED_MESSAGE = 'Something went wrong while saving. Nothing was changed. You can upload the file again.';

export class ImportCommit {
  constructor(private readonly d: CommitDeps) {}

  async commit(scope: PharmacyScope, input: CommitInput): Promise<CommitOutcome> {
    const finishedAt = this.d.clock.now();
    const whole = input.wholeFileReason !== undefined;
    const outcome: ImportOutcome = whole || input.accepted.length === 0 ? 'rejected_entirely' : input.rejections.length > 0 ? 'accepted_with_rejections' : 'accepted_fully';
    const counts = !whole && input.accepted.length > 0;
    const importId = this.d.ids.next('imp');
    const message = whole
      ? input.wholeFileReason ?? null
      : input.accepted.length === 0
        ? 'No row was valid, so nothing was saved.'
        : `${input.accepted.length} row${input.accepted.length === 1 ? '' : 's'} accepted${input.rejections.length > 0 ? `, ${input.rejections.length} rejected` : ''}.`;
    const record: Import = {
      id: importId,
      pharmacyId: scope.pharmacyId,
      source: input.source,
      startedAt: input.startedAt,
      finishedAt,
      status: 'finished',
      outcome,
      fileName: input.fileName,
      sizeBytes: input.sizeBytes,
      totalRows: input.totalRows,
      rowsAccepted: whole ? 0 : input.accepted.length,
      rowsRejected: whole ? 0 : input.rejections.length,
      rejections: input.rejections,
      countsAsUpdate: counts,
      message,
      createdAt: finishedAt,
    };
    try {
      const saved = await this.d.data.commitImport(scope, {
        import: record,
        rows: input.accepted.map((a) => ({ catalogId: a.catalogId, stock: a.stock, priceCents: a.priceCents })),
        sync: { id: this.d.ids.next('syn'), pharmacyId: scope.pharmacyId, source: input.source, at: finishedAt, counts, importId },
      });
      if (counts) await this.d.afterCountingUpdate(scope.pharmacyId);
      return { kind: 'finished', import: saved };
    } catch (e) {
      this.d.logger.error('import_commit_failed', { type: e instanceof Error ? e.name : 'unknown' });
      return { kind: 'failed', import: await this.recordFailure(scope, input, importId) };
    }
  }

  /** Records a failed import (no listing changed). Never throws: if even this fails, a transient record is returned. */
  async recordFailure(scope: PharmacyScope, input: Pick<CommitInput, 'source' | 'fileName' | 'sizeBytes' | 'totalRows' | 'startedAt'>, id?: string, message = FAILED_MESSAGE): Promise<Import> {
    const now = this.d.clock.now();
    const failed: Import = {
      id: id ?? this.d.ids.next('imp'),
      pharmacyId: scope.pharmacyId,
      source: input.source,
      startedAt: input.startedAt,
      finishedAt: now,
      status: 'failed',
      outcome: null,
      fileName: input.fileName,
      sizeBytes: input.sizeBytes,
      totalRows: input.totalRows,
      rowsAccepted: 0,
      rowsRejected: 0,
      rejections: [],
      countsAsUpdate: false,
      message,
      createdAt: now,
    };
    try {
      return await this.d.data.recordFailedImport(scope, failed);
    } catch {
      return failed;
    }
  }
}
