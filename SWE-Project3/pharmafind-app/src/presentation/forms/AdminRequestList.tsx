'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api-client';
import { SelectField } from '../components/FormField';
import { Notice } from '../components/StatusText';
import { KIND_WORDS, STATUS_WORDS } from './adminWords';

interface Item {
  id: string;
  pharmacyName: string;
  kind: string;
  status: string;
  submittedAt: string;
}

/** Verification requests for administrators, pending first (FR-015). */
export function AdminRequestList() {
  const [status, setStatus] = useState('');
  const [items, setItems] = useState<Item[] | null>(null);
  const [problem, setProblem] = useState<{ status: number; message: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ requests: Item[] }>(`/api/admin/requests${status ? `?status=${status}` : ''}`)
      .then((r) => {
        if (cancelled) return;
        setProblem(null);
        setItems(r.requests);
      })
      .catch((e) => {
        if (cancelled) return;
        setProblem(e instanceof ApiError ? { status: e.status, message: e.message } : { status: 0, message: 'Something went wrong.' });
      });
    return () => {
      cancelled = true;
    };
  }, [status]);

  if (problem) {
    if (problem.status === 401) {
      return (
        <Notice tone="warning">
          Please <Link href="/admin/login">log in as an administrator</Link>.
        </Notice>
      );
    }
    if (problem.status === 403) return <Notice tone="warning">This page is for administrators.</Notice>;
    return <Notice tone="error">{problem.message}</Notice>;
  }

  return (
    <div>
      <SelectField id="status-filter" label="Show requests" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">All requests</option>
        <option value="pending">Pending review</option>
        <option value="approved">Approved</option>
        <option value="rejected">Rejected</option>
      </SelectField>
      {items === null ? (
        <p>Loading requests…</p>
      ) : items.length === 0 ? (
        <p>There are no requests to show.</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full border-collapse text-left" data-testid="request-table">
            <caption className="mb-2 text-left font-semibold">Verification requests ({items.length})</caption>
            <thead>
              <tr>
                <th scope="col" className="border-b-2 border-pf-border p-2">Pharmacy</th>
                <th scope="col" className="border-b-2 border-pf-border p-2">Type</th>
                <th scope="col" className="border-b-2 border-pf-border p-2">Status</th>
                <th scope="col" className="border-b-2 border-pf-border p-2">Submitted</th>
                <th scope="col" className="border-b-2 border-pf-border p-2">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="border-b border-pf-border p-2 font-semibold">{r.pharmacyName}</th>
                  <td className="border-b border-pf-border p-2">{KIND_WORDS[r.kind] ?? r.kind}</td>
                  <td className="border-b border-pf-border p-2">{STATUS_WORDS[r.status] ?? r.status}</td>
                  <td className="border-b border-pf-border p-2">{new Date(r.submittedAt).toLocaleDateString()}</td>
                  <td className="border-b border-pf-border p-2">
                    <Link href={`/admin/requests/${r.id}`}>
                      {r.status === 'pending' ? 'Review' : 'View'}
                      <span className="sr-only"> {r.pharmacyName}</span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
