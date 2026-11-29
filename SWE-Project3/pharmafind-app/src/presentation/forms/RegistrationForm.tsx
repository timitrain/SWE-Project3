'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { registrationFieldsSchema } from '@/shared/schemas/pharmacy';
import { api } from '../api-client';
import { ErrorSummary } from '../components/ErrorSummary';
import { SelectField, TextField } from '../components/FormField';
import { fieldId, useApiForm } from '../useApiForm';

const MAX_BYTES = 4 * 1024 * 1024;

/** Registration form with the license document upload (FR-010, FR-011). Server validation is authoritative. */
export interface RegistrationInitial {
  name: string;
  phone: string;
  contactEmail: string;
  line1: string;
  city: string;
  state: string;
  postalCode: string;
  licenseNumber: string;
  accessibility: string;
}

export function RegistrationForm({ mode = 'register', initial }: { mode?: 'register' | 'resubmit'; initial?: RegistrationInitial }) {
  const router = useRouter();
  const form = useApiForm();
  const [v, setV] = useState<RegistrationInitial>(initial ?? { name: '', phone: '', contactEmail: '', line1: '', city: '', state: '', postalCode: '', licenseNumber: '', accessibility: 'unknown' });
  const [file, setFile] = useState<File | null>(null);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  const err = (k: string) => form.fields[k];

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const address = { line1: v.line1, city: v.city, state: v.state, postalCode: v.postalCode };
    const data = form.validate(registrationFieldsSchema, {
      name: v.name,
      phone: v.phone,
      contactEmail: v.contactEmail,
      address,
      licenseNumber: v.licenseNumber,
      accessibility: v.accessibility,
    });
    if (!data) return;
    if (!file) {
      form.setFields({ licenseDocument: 'Choose your license document (PDF, JPG or PNG).' });
      return;
    }
    if (file.size > MAX_BYTES) {
      form.setFields({ licenseDocument: 'The file is larger than 4 MB. Choose a smaller PDF, JPG or PNG file.' });
      return;
    }
    const body = new FormData();
    body.set('name', data.name);
    body.set('phone', data.phone);
    if (data.contactEmail) body.set('contactEmail', data.contactEmail);
    body.set('address', JSON.stringify(data.address));
    body.set('licenseNumber', data.licenseNumber);
    body.set('accessibility', data.accessibility);
    body.set('licenseDocument', file);
    await form.run(async () => {
      await api(mode === 'register' ? '/api/pharmacy' : '/api/pharmacy/resubmit', { method: 'POST', form: body });
      router.push('/portal/pharmacy');
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <ErrorSummary items={form.summary} />
      <TextField id="name" label="Pharmacy name" autoComplete="organization" required value={v.name} onChange={set('name')} error={err('name')} />
      <TextField id="phone" label="Phone number" type="tel" autoComplete="tel" required value={v.phone} onChange={set('phone')} error={err('phone')} />
      <TextField id="contactEmail" label="Public contact email (optional)" type="email" value={v.contactEmail} onChange={set('contactEmail')} error={err('contactEmail')} />
      <fieldset className="mb-4 border-0 p-0">
        <legend className="mb-2 font-semibold">Pharmacy address</legend>
        {err('address') ? (
          <p id="address-error" className="mb-2 font-semibold text-pf-danger">
            Error: {err('address')}
          </p>
        ) : null}
        <TextField id={fieldId('address.line1')} label="Street address" autoComplete="address-line1" required value={v.line1} onChange={set('line1')} error={err('address.line1')} />
        <TextField id={fieldId('address.city')} label="City" autoComplete="address-level2" required value={v.city} onChange={set('city')} error={err('address.city')} />
        <TextField id={fieldId('address.state')} label="State" autoComplete="address-level1" required value={v.state} onChange={set('state')} error={err('address.state')} />
        <TextField id={fieldId('address.postalCode')} label="Postal code" autoComplete="postal-code" required value={v.postalCode} onChange={set('postalCode')} error={err('address.postalCode')} />
      </fieldset>
      <TextField id="licenseNumber" label="License number" required value={v.licenseNumber} onChange={set('licenseNumber')} error={err('licenseNumber')} hint="As shown on your pharmacy license." />
      <SelectField
        id="accessibility"
        label="Is your pharmacy wheelchair accessible?"
        value={v.accessibility}
        onChange={set('accessibility')}
        error={err('accessibility')}
        hint="An administrator reviews this answer before it is shown to the public."
      >
        <option value="unknown">Unknown</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </SelectField>
      <TextField
        id="licenseDocument"
        name="licenseDocument"
        label="License document"
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        required
        hint="PDF, JPG or PNG, up to 4 MB."
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        error={err('licenseDocument')}
      />
      <button type="submit" className="pf-btn" disabled={form.busy}>
        {form.busy ? 'Sending…' : mode === 'register' ? 'Register pharmacy' : 'Resubmit for review'}
      </button>
    </form>
  );
}
