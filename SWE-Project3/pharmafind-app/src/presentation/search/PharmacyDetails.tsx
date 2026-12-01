'use client';

import type { RefObject } from 'react';
import { Notice } from '../components/StatusText';
import { DirectionsPanel } from './DirectionsPanel';
import type { DetailsResponseData, OriginBody } from './public-api';
import { ResultLine } from './ResultLine';

/**
 * One pharmacy's details (FR-025): name, address, contact details, verified badge, wheelchair access, freshness and
 * every matching in-stock presentation with its price. Text only; the same server-built values as search.
 */
export function PharmacyDetails({ data, term, headingRef, directionsOrigin }: { data: DetailsResponseData; term: string; headingRef: RefObject<HTMLHeadingElement | null>; directionsOrigin: OriginBody | undefined }) {
  const p = data.pharmacy;
  return (
    <section aria-labelledby="details-h" data-testid="details">
      <h2 id="details-h" ref={headingRef} tabIndex={-1} className="mb-2 text-xl font-bold">
        {p.name}
      </h2>
      <dl className="mb-4 grid gap-1">
        <div>
          <dt className="inline font-semibold">Address: </dt>
          <dd className="inline">
            {p.address.line1}, {p.address.city}, {p.address.state} {p.address.postalCode}
          </dd>
        </div>
        <div>
          <dt className="inline font-semibold">Phone: </dt>
          <dd className="inline">{p.phone}</dd>
        </div>
        {p.contactEmail ? (
          <div>
            <dt className="inline font-semibold">Email: </dt>
            <dd className="inline">{p.contactEmail}</dd>
          </div>
        ) : null}
        {p.distanceText ? (
          <div>
            <dt className="inline font-semibold">Distance: </dt>
            <dd className="inline">{p.distanceText} away</dd>
          </div>
        ) : null}
        <div>
          <dt className="inline font-semibold">Verification: </dt>
          <dd className="inline" data-testid="details-badge">
            {p.verifiedBadge}
          </dd>
        </div>
        <div>
          <dt className="inline font-semibold">Wheelchair access: </dt>
          <dd className="inline">{p.accessibility.text ?? 'No information'}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">Data: </dt>
          <dd className="inline" data-testid="details-freshness">
            {p.freshnessText}
          </dd>
        </div>
      </dl>
      <DirectionsPanel pharmacyId={p.pharmacyId} pharmacyName={p.name} origin={directionsOrigin} />
      <h3 className="mb-2 text-lg font-bold">In stock here for “{term}”</h3>
      {data.lines.length === 0 ? (
        <Notice>This pharmacy has no in-stock presentation matching “{term}” right now.</Notice>
      ) : (
        <ul className="m-0 list-none p-0">
          {data.lines.map((l) => (
            <li key={l.catalogId} className="mt-2 border-t border-pf-border pt-2" data-testid="details-line">
              <ResultLine line={l} pharmacy={p} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
