import type { Import } from '@/data/db/entities';

/** What staff see of an import (summary and a page of rejected rows). Cites data-model.md Import.rejections. */
export const REJECTIONS_PER_PAGE = 50;

export interface ImportSummaryView {
  id: string;
  source: 'csv' | 'feed';
  status: 'finished' | 'failed';
  outcome: 'rejected_entirely' | 'accepted_with_rejections' | 'accepted_fully' | null;
  fileName: string | null;
  startedAt: string;
  finishedAt: string;
  totalRows: number;
  rowsAccepted: number;
  rowsRejected: number;
  countsAsUpdate: boolean;
  message: string | null;
}

export interface ImportDetailView extends ImportSummaryView {
  rejections: Array<{ row: number; field: string; code: string; reason: string }>;
  page: number;
  pageCount: number;
}

export function toImportSummary(i: Import): ImportSummaryView {
  return {
    id: i.id,
    source: i.source,
    status: i.status,
    outcome: i.outcome,
    fileName: i.fileName,
    startedAt: i.startedAt.toISOString(),
    finishedAt: i.finishedAt.toISOString(),
    totalRows: i.totalRows,
    rowsAccepted: i.rowsAccepted,
    rowsRejected: i.rowsRejected,
    countsAsUpdate: i.countsAsUpdate,
    message: i.message,
  };
}

export function toImportDetail(i: Import, page = 1): ImportDetailView {
  const pageCount = Math.max(1, Math.ceil(i.rejections.length / REJECTIONS_PER_PAGE));
  const p = Math.min(Math.max(1, page), pageCount);
  const start = (p - 1) * REJECTIONS_PER_PAGE;
  return {
    ...toImportSummary(i),
    rejections: i.rejections.slice(start, start + REJECTIONS_PER_PAGE).map((r) => ({ row: r.row, field: r.field, code: r.code, reason: r.reason })),
    page: p,
    pageCount,
  };
}
