'use client';

import { useEffect, useState } from 'react';
import { api } from '../api-client';
import { Notice, StatusText, type Tone } from '../components/StatusText';

export interface ImportSummaryData {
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

export interface ImportDetailData extends ImportSummaryData {
  rejections: Array<{ row: number; field: string; code: string; reason: string }>;
  page: number;
  pageCount: number;
}

const RESULT: Record<NonNullable<ImportSummaryData['outcome']>, { text: string; tone: Tone }> = {
  accepted_fully: { text: 'Accepted: every row was saved', tone: 'success' },
  accepted_with_rejections: { text: 'Accepted: some rows were saved and some were rejected', tone: 'warning' },
  rejected_entirely: { text: 'Rejected: nothing was saved', tone: 'error' },
};

/**
 * Summary of one import (FR-008, FR-020a): rows accepted, rows rejected and a reason for each rejected row.
 * Every state is words ("Accepted", "Rejected", "Failed"), never colour alone. Rejected rows are a real
 * table with a caption; the reason names the row and column.
 */
export function ImportSummary({ summary, detail, heading }: { summary: ImportSummaryData; detail?: ImportDetailData | null; heading: string }) {
  const [page, setPage] = useState<ImportDetailData | null>(detail && detail.id === summary.id ? detail : null);
  const [problem, setProblem] = useState<string | null>(null);
  const failed = summary.status === 'failed';
  const hasRows = summary.rowsRejected > 0;

  useEffect(() => {
    if (!hasRows || failed) return;
    if (page && page.id === summary.id) return;
    let cancelled = false;
    api<ImportDetailData>(`/api/pharmacy/imports/${summary.id}`)
      .then((d) => !cancelled && setPage(d))
      .catch(() => !cancelled && setProblem('The rejected rows could not be loaded.'));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary.id, hasRows, failed]);

  async function go(n: number) {
    try {
      setPage(await api<ImportDetailData>(`/api/pharmacy/imports/${summary.id}?page=${n}`));
    } catch {
      setProblem('That page of rejected rows could not be loaded.');
    }
  }

  const result = summary.outcome ? RESULT[summary.outcome] : null;
  const when = new Date(summary.finishedAt).toLocaleString();
  return (
    <section aria-labelledby={`imp-${summary.id}`} className="pf-card mb-4" data-testid={`import-${summary.source}`}>
      <h3 id={`imp-${summary.id}`} className="mb-2 text-lg font-bold">
        {heading}
      </h3>
      {failed ? (
        <StatusText label="Result" value="Failed: nothing was changed" tone="error" testId="import-result">
          {summary.message ?? 'Something went wrong. Nothing was changed. You can upload the file again.'}
        </StatusText>
      ) : result ? (
        <StatusText label="Result" value={result.text} tone={result.tone} testId="import-result">
          {summary.message}
        </StatusText>
      ) : null}
      <p className="mb-1 mt-2">
        {summary.fileName ? <>File: {summary.fileName}. </> : null}
        Finished {when}.
      </p>
      {!failed ? (
        <ul className="mb-2 list-disc pl-5" data-testid="import-counts">
          <li>
            Rows accepted: <strong data-testid="rows-accepted">{summary.rowsAccepted}</strong>
          </li>
          <li>
            Rows rejected: <strong data-testid="rows-rejected">{summary.rowsRejected}</strong>
          </li>
          <li>Rows in the file: {summary.totalRows}</li>
        </ul>
      ) : null}
      {!failed && summary.countsAsUpdate ? <p className="mb-2">This counted as a successful update of your data.</p> : null}
      {!failed && !summary.countsAsUpdate ? <p className="mb-2">This did not count as an update: your last successful update time did not change.</p> : null}
      {problem ? <Notice tone="error">{problem}</Notice> : null}
      {page && page.rejections.length > 0 && hasRows ? (
        <div>
          <div className="relative overflow-x-auto" role="region" aria-label="Rejected rows table" tabIndex={0}>
            <table className="pf-table" data-testid="rejected-rows">
              <caption className="mb-2 text-left font-semibold">
                Rejected rows (page {page.page} of {page.pageCount})
              </caption>
              <thead>
                <tr>
                  <th scope="col">Row</th>
                  <th scope="col">Column</th>
                  <th scope="col">Why it was rejected</th>
                </tr>
              </thead>
              <tbody>
                {page.rejections.map((r, i) => (
                  <tr key={`${r.row}-${i}`}>
                    <th scope="row">Row {r.row}</th>
                    <td>{r.field}</td>
                    <td>{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {page.pageCount > 1 ? (
            <p className="mt-2 flex gap-2">
              <button type="button" className="pf-btn pf-btn-secondary" disabled={page.page <= 1} onClick={() => void go(page.page - 1)}>
                Previous page of rejected rows
              </button>
              <button type="button" className="pf-btn pf-btn-secondary" disabled={page.page >= page.pageCount} onClick={() => void go(page.page + 1)}>
                Next page of rejected rows
              </button>
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
