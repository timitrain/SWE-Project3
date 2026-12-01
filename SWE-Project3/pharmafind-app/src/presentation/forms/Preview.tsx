'use client';

import { useEffect, useState } from 'react';
import { api } from '../api-client';
import { Notice, StatusText } from '../components/StatusText';
import { OwnPharmacyGate } from '../ownPharmacy';

interface PreviewData {
  visibleToConsumers: boolean;
  notVisibleReason: string | null;
  lastSuccessfulUpdate: string | null;
  stale: boolean;
  verified: boolean;
  listings: Array<{
    catalogId: string;
    brandName: string;
    genericName: string;
    dosageForm: string;
    strength: string;
    packSize: string;
    prescriptionLabel: string;
    stockStatus: 'In stock' | 'Out of stock';
    price: string;
  }>;
  excluded: Array<{ catalogId: string; brandName: string; reason: string }>;
}

/** Consumer preview (FR-021): exactly the fields consumers see, with the pharmacy's one last-updated time. */
function Loader() {
  const [data, setData] = useState<PreviewData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api<PreviewData>('/api/pharmacy/preview')
      .then((r) => !cancelled && setData(r))
      .catch(() => !cancelled && setProblem('The preview could not be loaded. Please try again.'));
    return () => {
      cancelled = true;
    };
  }, []);
  if (problem) return <Notice tone="error">{problem}</Notice>;
  if (!data) return <p>Loading the preview…</p>;
  const updated = data.lastSuccessfulUpdate ? new Date(data.lastSuccessfulUpdate).toLocaleString() : 'No successful update yet';
  return (
    <div>
      <StatusText label="Verification status" value={data.verified ? 'Verified' : 'Not verified'} tone={data.verified ? 'success' : 'warning'} testId="preview-verified">
        {data.visibleToConsumers ? 'Consumers can see these listings.' : null}
      </StatusText>
      {data.notVisibleReason ? (
        <div className="mt-3" data-testid="not-visible">
          <Notice tone="warning">
            <strong>Consumers cannot see these listings yet.</strong> {data.notVisibleReason}
          </Notice>
        </div>
      ) : null}
      <p className="mt-3" data-testid="preview-updated">
        Last updated (the same for every listing): <strong>{updated}</strong>.{' '}
        {data.stale ? <strong>Likely out of date: consumers see this label on all your listings.</strong> : null}
      </p>
      {data.listings.length === 0 ? (
        <Notice>You have no listings consumers could see. Add listings first.</Notice>
      ) : (
        <div className="relative overflow-x-auto" role="region" aria-label="Consumer preview table" tabIndex={0}>
          <table className="pf-table" data-testid="preview-table">
            <caption className="mb-2 text-left font-semibold">Your listings as consumers see them</caption>
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Presentation</th>
                <th scope="col">Prescription</th>
                <th scope="col">Stock status</th>
                <th scope="col">Price</th>
                <th scope="col">Last updated</th>
              </tr>
            </thead>
            <tbody>
              {data.listings.map((l) => (
                <tr key={l.catalogId}>
                  <th scope="row">
                    {l.brandName} ({l.genericName})
                  </th>
                  <td>
                    {l.dosageForm}, {l.strength}, {l.packSize}
                  </td>
                  <td>{l.prescriptionLabel}</td>
                  <td>{l.stockStatus}</td>
                  <td>${l.price}</td>
                  <td>
                    {updated}
                    {data.stale ? ', likely out of date' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data.excluded.length > 0 ? (
        <section aria-labelledby="excluded-h" className="mt-4" data-testid="excluded">
          <h2 id="excluded-h" className="mb-2 text-lg font-bold">
            Listings consumers do not see
          </h2>
          <ul className="list-disc pl-5">
            {data.excluded.map((x) => (
              <li key={x.catalogId}>
                {x.brandName} ({x.catalogId}): {x.reason}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export function PreviewScreen() {
  return <OwnPharmacyGate>{() => <Loader />}</OwnPharmacyGate>;
}
