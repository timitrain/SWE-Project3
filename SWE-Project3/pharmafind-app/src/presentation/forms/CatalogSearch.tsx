'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, ApiError } from '../api-client';
import { TextField } from '../components/FormField';
import { Notice } from '../components/StatusText';

export interface CatalogProductView {
  catalogId: string;
  brandName: string;
  genericName: string;
  dosageForm: string;
  strength: string;
  packSize: string;
  prescriptionOnly: boolean;
  generalInfo: string;
  status: 'active' | 'discontinued';
}

interface Page {
  items: CatalogProductView[];
  next: string | null;
}

/** Read-only catalog search (FR-033). Staff find catalog IDs here; there are no edit controls. */
export function CatalogSearch() {
  const [q, setQ] = useState('');
  const [result, setResult] = useState<Page | null>(null);
  const [asked, setAsked] = useState<string>('');
  const [problem, setProblem] = useState<{ status: number; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(query: string, cursor: string | null, append: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      const params = new URLSearchParams();
      if (query) params.set('q', query);
      if (cursor) params.set('cursor', cursor);
      const page = await api<Page>(`/api/catalog?${params.toString()}`);
      setResult((prev) => (append && prev ? { items: [...prev.items, ...page.items], next: page.next } : page));
      setAsked(query);
    } catch (e) {
      setProblem(e instanceof ApiError ? { status: e.status, message: e.message } : { status: 0, message: 'Something went wrong. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  if (problem?.status === 401) {
    return (
      <Notice tone="warning">
        Please <Link href="/portal/login">log in</Link> to search the catalog.
      </Notice>
    );
  }
  if (problem?.status === 403) return <Notice tone="warning">The catalog search is for pharmacy staff.</Notice>;

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void load(q.trim(), null, false);
        }}
        className="mb-4"
      >
        <TextField
          id="catalog-q"
          label="Search by brand name, generic name or catalog ID"
          hint="For example: allerclear, cetirizine or PF-000107. Leave empty to list products."
          value={q}
          maxLength={120}
          onChange={(e) => setQ(e.target.value)}
        />
        <button type="submit" className="pf-btn" disabled={busy}>
          Search
        </button>
      </form>
      {problem ? <Notice tone="error">{problem.message}</Notice> : null}
      <div aria-live="polite" role="status" className="mb-2" data-testid="catalog-status">
        {busy ? 'Searching…' : result ? `${result.items.length} product${result.items.length === 1 ? '' : 's'} shown${asked ? ` for “${asked}”` : ''}.` : ''}
      </div>
      {result && result.items.length === 0 ? <Notice>No products match your search. Try another name or part of a name.</Notice> : null}
      {result && result.items.length > 0 ? (
        <div className="relative overflow-x-auto" role="region" aria-label="Catalog results table" tabIndex={0}>
          <table className="pf-table" data-testid="catalog-table">
            <caption className="mb-2 text-left font-semibold">Pharmafind product catalog (read-only)</caption>
            <thead>
              <tr>
                <th scope="col">Catalog ID</th>
                <th scope="col">Brand name</th>
                <th scope="col">Generic name</th>
                <th scope="col">Dosage form</th>
                <th scope="col">Strength</th>
                <th scope="col">Pack size</th>
                <th scope="col">Prescription</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((p) => (
                <tr key={p.catalogId}>
                  <th scope="row">{p.catalogId}</th>
                  <td>{p.brandName}</td>
                  <td>{p.genericName}</td>
                  <td>{p.dosageForm}</td>
                  <td>{p.strength}</td>
                  <td>{p.packSize}</td>
                  <td>{p.prescriptionOnly ? 'Prescription only' : 'Over the counter'}</td>
                  <td>{p.status === 'active' ? 'Active' : 'Discontinued'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {result?.next ? (
        <p className="mt-3">
          <button type="button" className="pf-btn pf-btn-secondary" disabled={busy} onClick={() => void load(asked, result.next, true)}>
            Show more products
          </button>
        </p>
      ) : null}
    </div>
  );
}
