'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { z } from 'zod';
import { addressSchema } from '@/shared/schemas/pharmacy';
import { api } from '../api-client';
import { ErrorSummary } from '../components/ErrorSummary';
import { TextField } from '../components/FormField';
import { OwnPharmacyGate, type Own } from '../ownPharmacy';
import { fieldId, useApiForm } from '../useApiForm';

/** Correct the address of a pending pharmacy whose location is unconfirmed (FR-011b): only the address can change. */
export function CorrectAddressForm({ own }: { own: Own }) {
  const router = useRouter();
  const form = useApiForm();
  const [a, setA] = useState({ ...own.address });
  const set = (k: keyof typeof a) => (e: React.ChangeEvent<HTMLInputElement>) => setA({ ...a, [k]: e.target.value });
  const err = (k: string) => form.fields[`address.${k}`] ?? (k === 'line1' ? form.fields.address : undefined);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = form.validate(z.object({ address: addressSchema }), { address: a });
    if (!parsed) return;
    await form.run(async () => {
      await api('/api/pharmacy', { method: 'PATCH', json: { address: parsed.address } });
      router.push('/portal/pharmacy');
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <ErrorSummary items={form.summary} />
      <TextField id={fieldId('address.line1')} label="Street address" autoComplete="address-line1" required value={a.line1} onChange={set('line1')} error={err('line1')} />
      <TextField id={fieldId('address.city')} label="City" autoComplete="address-level2" required value={a.city} onChange={set('city')} error={err('city')} />
      <TextField id={fieldId('address.state')} label="State" autoComplete="address-level1" required value={a.state} onChange={set('state')} error={err('state')} />
      <TextField id={fieldId('address.postalCode')} label="Postal code" autoComplete="postal-code" required value={a.postalCode} onChange={set('postalCode')} error={err('postalCode')} />
      <button type="submit" className="pf-btn" disabled={form.busy}>
        {form.busy ? 'Checking…' : 'Save the corrected address'}
      </button>
    </form>
  );
}

/** Client screen: only shown for a pending pharmacy whose location is not confirmed. */
export function CorrectAddressScreen() {
  return <OwnPharmacyGate need="canCorrectAddress">{(own) => <CorrectAddressForm own={own} />}</OwnPharmacyGate>;
}
