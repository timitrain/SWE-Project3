'use client';

import { useId, useState } from 'react';
import { Notice } from '../components/StatusText';
import { describeError, directionsPublic, type DirectionsResponseData, type OriginBody, type TravelMode } from './public-api';

const MODES: Array<{ id: TravelMode; label: string }> = [
  { id: 'driving', label: 'Driving' },
  { id: 'walking', label: 'Walking' },
  { id: 'transit', label: 'Public transit' },
];

/**
 * Directions for one pharmacy (FR-027 to FR-029). Asks the server only when the visitor presses "Get directions";
 * nothing is requested while results are shown. The answer is text: a link that opens the visitor's own maps app
 * in a new tab, or a plain message that always includes the pharmacy address. Driving is the default mode.
 */
export function DirectionsPanel({ pharmacyId, pharmacyName, origin }: { pharmacyId: string; pharmacyName: string; origin: OriginBody | undefined }) {
  const uid = useId();
  const [mode, setMode] = useState<TravelMode>('driving');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<DirectionsResponseData | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    if (!origin) return;
    setBusy(true);
    setError(null);
    try {
      setAnswer(await directionsPublic({ pharmacyId, origin, mode }));
    } catch (e) {
      setAnswer(null);
      setError(describeError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2" data-testid="directions-panel">
      <fieldset className="mb-2 border-0 p-0">
        <legend className="font-semibold">
          Travel mode<span className="sr-only"> for {pharmacyName}</span>
        </legend>
        <div className="flex flex-wrap gap-4">
          {MODES.map((m) => (
            <label key={m.id} className="flex items-center gap-1">
              <input type="radio" name={`mode-${uid}`} value={m.id} checked={mode === m.id} onChange={() => setMode(m.id)} />
              {m.label}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="button" className="pf-btn pf-btn-secondary" onClick={() => void ask()} disabled={busy || !origin}>
        Get directions<span className="sr-only"> to {pharmacyName}</span>
      </button>
      <div aria-live="polite" role="status" className="mt-2" data-testid="directions-result">
        {error ? <Notice tone="warning">{error}</Notice> : null}
        {answer?.outcome === 'route' && answer.url ? (
          <a href={answer.url} target="_blank" rel="noopener noreferrer" data-testid="directions-link">
            Open the route in your maps app<span className="sr-only"> ({answer.mode}, opens in a new tab)</span>
          </a>
        ) : null}
        {answer && answer.outcome !== 'route' && answer.message ? <Notice tone="warning">{answer.message}</Notice> : null}
      </div>
    </div>
  );
}
