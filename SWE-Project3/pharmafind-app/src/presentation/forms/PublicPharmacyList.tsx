'use client';

import { useEffect, useState } from 'react';
import { api } from '../api-client';
import { Notice } from '../components/StatusText';

interface Row {
  id: string;
  name: string;
  address: { line1: string; city: string; state: string; postalCode: string };
  phone: string;
  verified: true;
  accessibility: 'yes' | 'no' | 'unknown' | null;
}

const accessibilityText = (a: Row['accessibility']): string => {
  if (a === 'yes') return 'Wheelchair accessible: Yes';
  if (a === 'no') return 'Wheelchair accessible: No';
  return 'Wheelchair accessible: No information available';
};

/** INTERIM page (plan T095): feature 003 replaces it with the real search screens and must remove this page. */
export function PublicPharmacyList() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ pharmacies: Row[] }>('/api/public/pharmacies')
      .then((r) => !cancelled && setRows(r.pharmacies))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <Notice tone="error">{error}</Notice>;
  if (!rows) return <p>Loading pharmacies…</p>;
  if (rows.length === 0) return <p>No verified pharmacies to show yet.</p>;
  return (
    <ul className="m-0 list-none p-0" data-testid="pharmacy-list">
      {rows.map((p) => (
        <li key={p.id} className="pf-card mb-3" data-testid="pharmacy-item">
          <h2 className="mb-1 text-lg font-bold">{p.name}</h2>
          <p className="mb-1 font-semibold" data-testid="verified-badge">
            Verified pharmacy
          </p>
          <p className="mb-1">
            {p.address.line1}, {p.address.city}, {p.address.state} {p.address.postalCode} · {p.phone}
          </p>
          <p className="m-0" data-testid="accessibility-text">
            {accessibilityText(p.accessibility)}
          </p>
        </li>
      ))}
    </ul>
  );
}
