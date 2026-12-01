'use client';

import { useEffect, useState } from 'react';
import { api } from '../api-client';
import type { TypedAddress } from './public-api';

interface Help {
  addresses: Array<{ label: string; address: TypedAddress }>;
  demoLocation: { lat: number; lng: number };
}

/**
 * Demo aids (DEMO_MODE only): the typed addresses the Geocoding mock knows, as suggestions for the address field,
 * and a "Use demo location" button with fixed coordinates inside the demo city. It renders nothing when demo mode
 * is off (the help route answers 404). Nothing is stored and nothing extra is logged.
 */
export function DemoSearchHelp({ onAddress, onCoords }: { onAddress: (a: TypedAddress) => void; onCoords: (lat: number, lng: number, label: string) => void }) {
  const [help, setHelp] = useState<Help | null>(null);
  useEffect(() => {
    let cancelled = false;
    api<Help>('/api/demo/search-help')
      .then((h) => !cancelled && setHelp(h))
      .catch(() => undefined); // not in demo mode: show nothing
    return () => {
      cancelled = true;
    };
  }, []);
  if (!help) return null;
  return (
    <aside aria-labelledby="demo-help-h" className="pf-notice mb-4" data-testid="demo-help">
      <h3 id="demo-help-h" className="mb-1 text-base font-bold">
        Demo help
      </h3>
      <p className="mb-2 text-sm">This demo knows only a few addresses. Pick one to fill the address fields, or use a fixed location inside the demo city.</p>
      <ul className="mb-2 list-none p-0">
        {help.addresses.map((a) => (
          <li key={a.address.line1} className="mb-1">
            <button type="button" className="pf-btn pf-btn-secondary" onClick={() => onAddress(a.address)}>
              {a.address.line1}, {a.address.city}, {a.address.state} {a.address.postalCode}
              <span className="sr-only"> ({a.label})</span>
            </button>{' '}
            <span className="text-sm">{a.label}</span>
          </li>
        ))}
      </ul>
      <button type="button" className="pf-btn" onClick={() => onCoords(help.demoLocation.lat, help.demoLocation.lng, 'the demo location')}>
        Use demo location
      </button>
    </aside>
  );
}
