'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '../api-client';
import { ErrorSummary } from '../components/ErrorSummary';
import { SelectField, TextField } from '../components/FormField';
import { Notice } from '../components/StatusText';
import { OwnPharmacyGate, type Own } from '../ownPharmacy';
import { useApiForm } from '../useApiForm';

/**
 * Edit a verified pharmacy (FR-021a, FR-021b). Name, address and license number are shown but cannot be
 * changed. Changing the phone or contact email needs an explicit confirmation because it hides the pharmacy
 * until an administrator approves it; changing only the accessibility answer keeps it live.
 */
export function EditPharmacyForm({ own }: { own: Own }) {
  const router = useRouter();
  const form = useApiForm();
  const [phone, setPhone] = useState(own.phone);
  const [email, setEmail] = useState(own.contactEmail ?? '');
  const [accessibility, setAccessibility] = useState(own.accessibilityClaimed);
  const [confirm, setConfirm] = useState(false);

  const contactChanged = phone.trim() !== own.phone || email.trim() !== (own.contactEmail ?? '');
  const accessibilityChanged = accessibility !== own.accessibilityClaimed;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!contactChanged && !accessibilityChanged) {
      form.setMessage('You have not changed anything.');
      return;
    }
    if (contactChanged && !confirm) {
      form.setFields({ confirmWillHide: 'Confirm that you understand your pharmacy will be hidden until it is approved again.' });
      return;
    }
    const json: Record<string, unknown> = {};
    if (phone.trim() !== own.phone) json.phone = phone.trim();
    if (email.trim() !== (own.contactEmail ?? '')) json.contactEmail = email.trim() === '' ? null : email.trim();
    if (accessibilityChanged) json.accessibility = accessibility;
    if (contactChanged) json.confirmWillHide = true;
    await form.run(async () => {
      await api('/api/pharmacy', { method: 'PATCH', json });
      router.push('/portal/pharmacy');
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <ErrorSummary items={form.summary} />
      <dl className="mb-4 grid gap-1">
        <div><dt className="inline font-semibold">Name: </dt><dd className="inline">{own.name} (cannot be changed while verified)</dd></div>
        <div><dt className="inline font-semibold">Address: </dt><dd className="inline">{own.address.line1}, {own.address.city}, {own.address.state} {own.address.postalCode} (cannot be changed while verified)</dd></div>
        <div><dt className="inline font-semibold">License number: </dt><dd className="inline">{own.licenseNumber} (cannot be changed while verified)</dd></div>
      </dl>
      <TextField id="phone" label="Phone number" type="tel" autoComplete="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} error={form.fields.phone} />
      <TextField id="contactEmail" label="Public contact email (optional)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} error={form.fields.contactEmail} />
      {contactChanged ? (
        <div className="mb-4">
          <Notice tone="warning">
            <strong>Warning:</strong> changing contact details sends your pharmacy back to pending review. It is hidden from consumers until an administrator approves it again.
          </Notice>
          <div className="mt-2">
            <input id="confirmWillHide" name="confirmWillHide" type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} aria-describedby={form.fields.confirmWillHide ? 'confirmWillHide-error' : undefined} />{' '}
            <label htmlFor="confirmWillHide">I understand and want to continue</label>
            {form.fields.confirmWillHide ? <p id="confirmWillHide-error" className="mt-1 font-semibold text-pf-danger">Error: {form.fields.confirmWillHide}</p> : null}
          </div>
        </div>
      ) : null}
      <SelectField
        id="accessibility"
        label="Is your pharmacy wheelchair accessible?"
        value={accessibility}
        onChange={(e) => setAccessibility(e.target.value as Own['accessibilityClaimed'])}
        error={form.fields.accessibility}
        hint="An administrator reviews a change before it is shown to the public. Until then consumers keep seeing the last reviewed answer."
      >
        <option value="unknown">Unknown</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </SelectField>
      <button type="submit" className="pf-btn" disabled={form.busy}>
        {form.busy ? 'Saving…' : 'Save changes'}
      </button>
    </form>
  );
}

/** Client screen: loads the caller's pharmacy (only when it can be edited) and shows the form. */
export function EditPharmacyScreen() {
  return <OwnPharmacyGate need="canEdit">{(own) => <EditPharmacyForm own={own} />}</OwnPharmacyGate>;
}
