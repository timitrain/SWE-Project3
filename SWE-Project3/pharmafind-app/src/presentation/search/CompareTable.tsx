'use client';

import type { RefObject } from 'react';
import { DirectionsPanel } from './DirectionsPanel';
import type { CompareResponseData, OriginBody } from './public-api';

/**
 * The side-by-side comparison (FR-024, FR-026, FR-033): a real table with a caption, one column per item (its
 * header names the pharmacy, its address and its own presentation) and one row per detail with a row header, so a
 * screen reader reads it by row and column. Prices of different presentations are never presented as equivalent:
 * each column states its own dosage form, strength and pack size. Text only; no rule lives here.
 */
export function CompareTable({
  data,
  onDrop,
  onDetails,
  headingRef,
  directionsOrigin,
}: {
  data: CompareResponseData;
  directionsOrigin: OriginBody | undefined;
  onDrop: (index: number) => void;
  onDetails: (pharmacyId: string) => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <section aria-labelledby="compare-h" data-testid="comparison">
      <h2 id="compare-h" ref={headingRef} tabIndex={-1} className="mb-2 text-xl font-bold">
        Comparison: {data.medicine}
      </h2>
      <p className="mb-3">All of these are for {data.medicine}. Each column shows its own presentation, so prices for different presentations are not the same item.</p>
      <div className="relative overflow-x-auto" role="region" aria-label="Comparison table" tabIndex={0}>
        <table className="pf-table" data-testid="compare-table">
          <caption className="mb-2 text-left font-semibold">
            {data.items.length} results for {data.medicine}, side by side
          </caption>
          <thead>
            <tr>
              <th scope="col">Detail</th>
              {data.items.map((i) => (
                <th scope="col" key={`${i.pharmacyId}-${i.line.catalogId}`}>
                  {i.name}
                  <span className="block font-normal">
                    {i.address.line1}, {i.address.city}
                  </span>
                  <span className="block font-normal">
                    {i.line.dosageForm}, {i.line.strength}, {i.line.packSize}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <Row label="Product" cells={data.items.map((i) => `${i.line.brandName} (${i.line.genericName})`)} />
            <Row label="Presentation" cells={data.items.map((i) => `${i.line.dosageForm}, ${i.line.strength}, ${i.line.packSize}`)} />
            <Row label="Stock status" cells={data.items.map((i) => i.line.stockStatus)} />
            <Row label="Price" cells={data.items.map((i) => `$${i.line.price}`)} />
            <Row label="Distance" cells={data.items.map((i) => i.distanceText ?? 'Not available')} />
            <Row label="Last updated" cells={data.items.map((i) => i.freshnessText)} />
            <Row label="Prescription" cells={data.items.map((i) => i.line.prescriptionLabel)} />
            <Row label="Wheelchair access" cells={data.items.map((i) => i.accessibility.text ?? 'No information')} />
            <Row label="Verified" cells={data.items.map((i) => i.verifiedBadge)} />
            <tr>
              <th scope="row">Actions</th>
              {data.items.map((i, idx) => (
                <td key={`a-${i.pharmacyId}-${i.line.catalogId}`}>
                  <button type="button" className="pf-btn pf-btn-secondary mb-1" onClick={() => onDrop(idx)}>
                    Take out
                    <span className="sr-only">
                      {' '}
                      {i.name}, {i.line.strength}, {i.line.packSize} from the comparison
                    </span>
                  </button>{' '}
                  <button type="button" className="pf-btn pf-btn-secondary" onClick={() => onDetails(i.pharmacyId)}>
                    Pharmacy details<span className="sr-only"> for {i.name}</span>
                  </button>
                  <DirectionsPanel pharmacyId={i.pharmacyId} pharmacyName={i.name} origin={directionsOrigin} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Row({ label, cells }: { label: string; cells: string[] }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      {cells.map((c, i) => (
        <td key={`${label}-${i}`}>{c}</td>
      ))}
    </tr>
  );
}
