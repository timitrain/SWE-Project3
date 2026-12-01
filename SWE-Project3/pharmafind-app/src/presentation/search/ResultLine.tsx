import type { PharmacyFieldsData, ResultLineData } from './public-api';

/**
 * One result line (FR-015 to FR-018): brand and generic name, the exact presentation, stock status, price, the
 * prescription label, the verified badge, the pharmacy's single last-updated time (with "Likely out of date"
 * in words when it is older than 24 hours) and the reviewed wheelchair note when there is one. Every status is
 * text, never colour, icon or position alone. Pure display: the values and labels all come from the server.
 */
export function ResultLine({ line, pharmacy, medicineLabel }: { line: ResultLineData; pharmacy: PharmacyFieldsData; medicineLabel?: boolean }) {
  return (
    <div data-testid="result-line-body">
      {medicineLabel ? (
        <p className="m-0 font-semibold" data-testid="medicine-label">
          Medicine: {line.medicine}
        </p>
      ) : null}
      <p className="m-0">
        <strong>{line.brandName}</strong> ({line.genericName}), {line.dosageForm}, {line.strength}, {line.packSize}
      </p>
      <p className="m-0">
        <span data-testid="stock-status">{line.stockStatus}</span> · <span data-testid="price">${line.price}</span> · <span data-testid="rx">{line.prescriptionLabel}</span>
      </p>
      <p className="m-0 text-sm">
        <span data-testid="verified-badge">{pharmacy.verifiedBadge}</span> ·{' '}
        <span data-testid="freshness" className={pharmacy.stale ? 'font-bold' : undefined}>
          {pharmacy.freshnessText}
        </span>
        {pharmacy.accessibility.text ? (
          <>
            {' '}
            · <span data-testid="accessibility">{pharmacy.accessibility.text}</span>
          </>
        ) : null}
      </p>
    </div>
  );
}
