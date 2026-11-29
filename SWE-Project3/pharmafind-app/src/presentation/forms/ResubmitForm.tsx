'use client';

import { OwnPharmacyGate, type Own } from '../ownPharmacy';
import { RegistrationForm } from './RegistrationForm';

/** Resubmit a rejected pharmacy: the form starts with the current details; a new license document is required. */
export function ResubmitForm({ own }: { own: Own }) {
  return (
    <RegistrationForm
      mode="resubmit"
      initial={{
        name: own.name,
        phone: own.phone,
        contactEmail: own.contactEmail ?? '',
        line1: own.address.line1,
        city: own.address.city,
        state: own.address.state,
        postalCode: own.address.postalCode,
        licenseNumber: own.licenseNumber,
        accessibility: own.accessibilityClaimed,
      }}
    />
  );
}

/** Client screen: only shown for a rejected pharmacy. */
export function ResubmitScreen() {
  return <OwnPharmacyGate need="canResubmit">{(own) => <ResubmitForm own={own} />}</OwnPharmacyGate>;
}
