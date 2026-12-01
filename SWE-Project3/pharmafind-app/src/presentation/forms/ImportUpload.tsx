'use client';

import { useRef, useState } from 'react';
import { api, ApiError } from '../api-client';
import { ErrorSummary } from '../components/ErrorSummary';
import { Notice } from '../components/StatusText';
import { OwnPharmacyGate } from '../ownPharmacy';
import { ImportSummary, type ImportDetailData } from './ImportSummary';

const MAX_BYTES = 4 * 1024 * 1024;

const TOO_BIG = 'The file is larger than 4 MB. Nothing was saved. Split it into smaller files.';

/**
 * CSV upload (US2). The whole file is checked and saved during the upload; the screen says so in text
 * ("Checking your file…") and shows the summary when it finishes. The 4 MB check here is early feedback
 * only: the server and Feed Import stay authoritative (research R-05).
 */
function Upload({ pharmacyId }: { pharmacyId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<ImportDetailData | null>(null);
  const [rejectedMessage, setRejectedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  async function submit() {
    setDetail(null);
    setRejectedMessage(null);
    setError(null);
    setFailed(null);
    const file = input.current?.files?.[0];
    if (!file) {
      setError('Choose a CSV file first.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setRejectedMessage(TOO_BIG);
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.set('file', file);
      setDetail(await api<ImportDetailData>('/api/pharmacy/imports', { method: 'POST', form }));
    } catch (e) {
      if (e instanceof ApiError && e.code === 'file_too_large') setRejectedMessage(TOO_BIG);
      else if (e instanceof ApiError && e.code === 'import_failed') setFailed(e.message);
      else setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <ErrorSummary items={error ? [{ fieldId: 'csv-file', message: error }] : []} />
      <section aria-labelledby="upload-h" className="pf-card mb-6">
        <h2 id="upload-h" className="mb-2 text-lg font-bold">
          Upload a CSV file
        </h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="mb-4">
            <label htmlFor="csv-file" className="mb-1 block font-semibold">
              CSV file in the Pharmafind standard format
            </label>
            <p id="csv-file-hint" className="mb-1 text-sm text-pf-muted">
              A file whose name ends in .csv, at most 4 MB and 10,000 rows. The whole file is checked while you wait.
            </p>
            <input id="csv-file" ref={input} type="file" accept=".csv,text/csv" aria-describedby="csv-file-hint" className="pf-input" />
          </div>
          <button type="submit" className="pf-btn" disabled={busy}>
            Upload and check the file
          </button>
        </form>
        <div aria-live="polite" role="status" className="mt-3 min-h-6" data-testid="upload-status">
          {busy ? 'Checking your file…' : detail ? 'Finished checking your file. The summary is below.' : ''}
        </div>
      </section>

      {rejectedMessage ? (
        <div className="mb-4" data-testid="upload-rejected">
          <Notice tone="error">
            <strong>Rejected: nothing was saved.</strong> {rejectedMessage}
          </Notice>
        </div>
      ) : null}
      {failed ? (
        <div className="mb-4" data-testid="upload-failed">
          <Notice tone="error">
            <strong>Failed: nothing was changed.</strong> {failed}
          </Notice>
        </div>
      ) : null}
      {detail ? <ImportSummary heading="Summary of the file you just uploaded" summary={detail} detail={detail} /> : null}

      <section aria-labelledby="format-h" className="pf-card mb-6">
        <h2 id="format-h" className="mb-2 text-lg font-bold">
          The standard format
        </h2>
        <ul className="mb-3 list-disc break-words pl-5">
          <li>
            Plain UTF-8 text with a first line naming the columns exactly: <code>catalog_id</code>, <code>stock</code>, <code>price</code> and, optionally, <code>pharmacy_id</code>.
          </li>
          <li>
            One product per line, separated by commas. Find catalog IDs (like <code>PF-000123</code>) on the catalog page. No quotes or commas inside values.
          </li>
          <li>
            <code>stock</code>: a whole number from 0 to 1000000. <code>price</code>: US dollars, greater than 0, at most two decimals, for example <code>12.50</code>. No dollar sign, no thousands separator.
          </li>
          <li>
            If you use the <code>pharmacy_id</code> column, every row must contain your pharmacy ID: <strong className="break-all" data-testid="pharmacy-id">{pharmacyId}</strong>. Otherwise the whole file is rejected.
          </li>
          <li>A bad row is rejected and never corrected; the other rows are saved. A file that is not in the format is rejected entirely. Products not in the file are not changed.</li>
        </ul>
        <p className="mb-2">Example:</p>
        <pre className="mb-3 overflow-x-auto rounded border border-pf-border bg-pf-surface p-3">{`catalog_id,stock,price
PF-000101,24,12.50
PF-000102,0,5`}</pre>
        <p>
          <a href="/api/pharmacy/imports/template" download>
            Download an empty template (header row only)
          </a>
        </p>
      </section>
    </div>
  );
}

export function ImportUploadScreen() {
  return <OwnPharmacyGate>{(own) => <Upload pharmacyId={own.id} />}</OwnPharmacyGate>;
}
