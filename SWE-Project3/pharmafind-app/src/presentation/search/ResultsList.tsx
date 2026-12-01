'use client';

import type { RefObject } from 'react';
import { Notice } from '../components/StatusText';
import { DirectionsPanel } from './DirectionsPanel';
import type { OriginBody, PharmacyGroupData, ResultLineData, SearchResponseData } from './public-api';
import { ResultLine } from './ResultLine';

/**
 * The results of one search (FR-012, FR-013, FR-015, FR-033): the outcome message and notices, pharmacies in the
 * order the server returned them (nearest first), and one line per matching presentation. Pharmacy name and
 * address, distance, presentation, stock status and price are visible without any extra tap. Text only: no
 * ranking, filtering or labelling rule lives here.
 */
export function ResultsList({
  data,
  pharmacies,
  term,
  busy,
  onMore,
  headingRef,
  selected,
  onToggle,
  onDetails,
  directionsOrigin,
}: {
  data: SearchResponseData;
  pharmacies: PharmacyGroupData[];
  term: string;
  busy: boolean;
  onMore: () => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** Keys `pharmacyId|catalogId` of the lines selected for comparison (held by the screen, never stored). */
  selected: Set<string>;
  onToggle: (pharmacy: PharmacyGroupData, line: ResultLineData, checked: boolean) => void;
  onDetails: (pharmacy: PharmacyGroupData) => void;
  directionsOrigin: OriginBody | undefined;
}) {
  const hasMore = data.page < data.pageCount;
  return (
    <section aria-labelledby="results-h" data-testid="results">
      <h2 id="results-h" ref={headingRef} tabIndex={-1} className="mb-2 text-xl font-bold">
        Results for “{term}”
      </h2>
      {data.notices.length > 0 ? (
        <ul className="mb-3 list-none p-0" data-testid="notices" aria-live="polite">
          {data.notices.map((n) => (
            <li key={n} className="mb-2">
              <Notice tone="warning">{n}</Notice>
            </li>
          ))}
        </ul>
      ) : null}
      {data.medicines.length > 1 && pharmacies.length > 0 ? (
        <div className="mb-3" data-testid="medicines-notice">
          <Notice tone="warning">
            Your search matches more than one medicine: <strong>{data.medicines.join(', ')}</strong>. They are different medicines and are not interchangeable. Each result names its own medicine; only results for the same medicine can be compared.
          </Notice>
        </div>
      ) : null}
      {data.message ? (
        <div className="mb-4" data-testid="outcome-message">
          <Notice tone={data.outcome === 'results' ? 'neutral' : 'warning'}>{data.message}</Notice>
        </div>
      ) : null}
      {pharmacies.length > 0 ? (
        <>
          <p className="mb-3" data-testid="result-count" aria-live="polite">
            {data.totalPharmacies} pharmac{data.totalPharmacies === 1 ? 'y has' : 'ies have'} it in stock
            {data.distanceAvailable ? ', nearest first' : ', in alphabetical order'}. Showing {pharmacies.length}.
          </p>
          <ul className="m-0 list-none p-0">
            {pharmacies.map((p) => (
              <li key={p.pharmacyId} className="pf-card mb-4" data-testid="pharmacy-result">
                <h3 className="mb-1 text-lg font-bold">{p.name}</h3>
                <p className="mb-1">
                  {p.address.line1}, {p.address.city}, {p.address.state} {p.address.postalCode}
                  {p.distanceText ? (
                    <>
                      {' '}
                      · <span data-testid="distance">{p.distanceText} away</span>
                    </>
                  ) : null}
                </p>
                <p className="mb-1">
                  <button type="button" className="pf-btn pf-btn-secondary" onClick={() => onDetails(p)}>
                    Pharmacy details<span className="sr-only"> for {p.name}, {p.address.line1}</span>
                  </button>
                </p>
                <DirectionsPanel pharmacyId={p.pharmacyId} pharmacyName={p.name} origin={directionsOrigin} />
                <ul className="m-0 list-none p-0">
                  {p.lines.map((l) => (
                    <li key={l.catalogId} className="mt-2 border-t border-pf-border pt-2" data-testid="result-line">
                      <ResultLine line={l} pharmacy={p} medicineLabel={data.medicines.length > 1} />
                      <label className="mt-1 flex items-center gap-2">
                        <input type="checkbox" checked={selected.has(`${p.pharmacyId}|${l.catalogId}`)} onChange={(e) => onToggle(p, l, e.target.checked)} />
                        Compare
                        <span className="sr-only">
                          {' '}
                          {p.name}, {l.brandName} {l.strength}, {l.packSize}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          {hasMore ? (
            <p>
              <button type="button" className="pf-btn pf-btn-secondary" onClick={onMore} disabled={busy}>
                Show more pharmacies
              </button>
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
