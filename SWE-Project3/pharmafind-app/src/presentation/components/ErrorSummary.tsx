'use client';

import { useEffect, useRef } from 'react';

/**
 * Error summary (plan T044): receives focus when errors appear and is announced to screen readers; each
 * entry names the field at fault in text and links to it (WCAG 3.3.1, 4.1.3).
 */
export interface SummaryItem {
  fieldId?: string;
  message: string;
}

export function ErrorSummary({ title = 'There is a problem', items }: { title?: string; items: SummaryItem[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const signature = items.map((i) => `${i.fieldId ?? ''}:${i.message}`).join('|');
  useEffect(() => {
    if (items.length > 0) ref.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  if (items.length === 0) return null;
  return (
    <div ref={ref} tabIndex={-1} role="alert" className="pf-notice pf-notice-error mb-4" data-testid="error-summary">
      <h2 className="m-0 text-lg font-bold">{title}</h2>
      <ul className="mb-0 mt-2 list-disc pl-5">
        {items.map((i, idx) => (
          <li key={`${i.fieldId ?? 'x'}-${idx}`}>{i.fieldId ? <a href={`#${i.fieldId}`}>{i.message}</a> : i.message}</li>
        ))}
      </ul>
    </div>
  );
}
