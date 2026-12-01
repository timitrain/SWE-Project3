'use client';

import { useState, type ReactNode } from 'react';
import { TextField } from '../components/FormField';
import type { TypedAddress } from './public-api';

/**
 * The search form (FR-001, FR-006). The origin is either the visitor's current location (browser permission) or
 * a typed street, city, state and ZIP; city and state start as the demo city and state because this screen cannot
 * read server configuration. No rule lives here: every message about the term or address comes from the server.
 * The visitor's location is held in this tab's memory only.
 */
export const DEMO_CITY = 'Lakeside';
export const DEMO_STATE = 'TX';

export interface SearchFormValues {
  term: string;
  originKind: 'address' | 'coords';
  address: TypedAddress;
  coords: { lat: number; lng: number; label: string } | null;
  accessibleOnly: boolean;
}

export const emptyForm = (): SearchFormValues => ({
  term: '',
  originKind: 'address',
  address: { line1: '', city: DEMO_CITY, state: DEMO_STATE, postalCode: '' },
  coords: null,
  accessibleOnly: false,
});

export function SearchForm({
  values,
  onChange,
  onSubmit,
  busy,
  fields,
  children,
}: {
  values: SearchFormValues;
  onChange: (v: SearchFormValues) => void;
  onSubmit: () => void;
  busy: boolean;
  fields: Record<string, string>;
  children?: ReactNode;
}) {
  const [locationNote, setLocationNote] = useState<string>('');

  function useCurrentLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationNote('Your browser cannot share its location. Type an address instead.');
      return;
    }
    setLocationNote('Asking your browser for your location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange({ ...values, originKind: 'coords', coords: { lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'Your current location' } });
        setLocationNote('Using your current location. It is used for this search only and is not stored.');
      },
      () => setLocationNote('We could not get your location. Allow location access in your browser, or type an address instead.'),
      { timeout: 10_000, maximumAge: 0 },
    );
  }

  const setAddress = (patch: Partial<TypedAddress>) => onChange({ ...values, originKind: 'address', address: { ...values.address, ...patch } });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      noValidate
      className="mb-6"
      aria-label="Search for a medicine"
    >
      <TextField
        id="term"
        label="Medicine name (brand or generic)"
        hint="For example ibuprofen or Allerclear. You can type just the start of the name."
        required
        autoComplete="off"
        value={values.term}
        error={fields.term}
        onChange={(e) => onChange({ ...values, term: e.target.value })}
      />
      <fieldset className="mb-4 border-0 p-0">
        <legend className="mb-1 font-semibold">Where should we search from?</legend>
        <p className="mb-2 text-sm text-pf-muted">Pharmacies are listed nearest first. Your location is used only for this search and is never stored.</p>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <button type="button" className="pf-btn pf-btn-secondary" onClick={useCurrentLocation} disabled={busy}>
            Use my current location
          </button>
          {values.originKind === 'coords' && values.coords ? (
            <span data-testid="origin-chosen">Searching from: {values.coords.label}.</span>
          ) : null}
        </div>
        <div aria-live="polite" role="status" className="mb-2 min-h-5 text-sm" data-testid="location-note">
          {locationNote}
        </div>
        <p className="mb-2 font-semibold">Or type an address</p>
        <TextField
          id="origin-address-line1"
          label="Street address"
          autoComplete="street-address"
          value={values.address.line1}
          error={fields['origin.address.line1']}
          onChange={(e) => setAddress({ line1: e.target.value })}
        />
        <div className="grid gap-x-4 sm:grid-cols-3">
          <TextField id="origin-address-city" label="City" autoComplete="address-level2" value={values.address.city} error={fields['origin.address.city']} onChange={(e) => setAddress({ city: e.target.value })} />
          <TextField
            id="origin-address-state"
            label="State (2 letters)"
            autoComplete="address-level1"
            maxLength={2}
            value={values.address.state}
            error={fields['origin.address.state']}
            onChange={(e) => setAddress({ state: e.target.value })}
          />
          <TextField
            id="origin-address-postalCode"
            label="ZIP code"
            autoComplete="postal-code"
            inputMode="numeric"
            value={values.address.postalCode}
            error={fields['origin.address.postalCode']}
            onChange={(e) => setAddress({ postalCode: e.target.value })}
          />
        </div>
        {values.originKind === 'coords' && values.coords ? (
          <p className="text-sm text-pf-muted">You chose your current location. Typing in an address field switches back to the address.</p>
        ) : null}
      </fieldset>
      <div className="mb-4">
        <label className="flex items-center gap-2" htmlFor="accessible-only">
          <input id="accessible-only" type="checkbox" checked={values.accessibleOnly} onChange={(e) => onChange({ ...values, accessibleOnly: e.target.checked })} />
          Show only wheelchair accessible pharmacies
        </label>
        <p className="mt-1 text-sm text-pf-muted">Off by default. Pharmacies whose wheelchair access is not known are left out when this is on, and we tell you how many.</p>
      </div>
      {children}
      <button type="submit" className="pf-btn" disabled={busy}>
        Search
      </button>
    </form>
  );
}
