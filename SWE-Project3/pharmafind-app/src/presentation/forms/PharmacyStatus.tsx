'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api-client';
import { Notice, StatusText, type Tone } from '../components/StatusText';
import type { Own } from '../ownPharmacy';


const word = { yes: 'Yes', no: 'No', unknown: 'Unknown' } as const;

const STATUS: Record<Own['verificationStatus'], { label: string; tone: Tone; text: string }> = {
  pending: { label: 'Pending', tone: 'warning', text: 'Your registration is waiting for an administrator to review it. Your pharmacy is hidden from consumers until it is verified.' },
  verified: { label: 'Verified and live', tone: 'success', text: 'Your pharmacy is verified. Consumers can see it.' },
  rejected: { label: 'Rejected', tone: 'error', text: 'Your registration was not approved. Your pharmacy is hidden from consumers.' },
};

/** The staff member's pharmacy status screen (FR-014, FR-020). Status is always stated in words. */
export function PharmacyStatus() {
  const [own, setOwn] = useState<Own | null | undefined>(undefined);
  const [problem, setProblem] = useState<{ status: number; message: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ pharmacy: Own | null }>('/api/pharmacy')
      .then((r) => !cancelled && setOwn(r.pharmacy))
      .catch((e) => {
        if (cancelled) return;
        setProblem(e instanceof ApiError ? { status: e.status, message: e.message } : { status: 0, message: 'Something went wrong.' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (problem) {
    if (problem.status === 401) {
      return (
        <Notice tone="warning">
          Please <Link href="/portal/login">log in</Link> to see your pharmacy.
        </Notice>
      );
    }
    if (problem.status === 403) return <Notice tone="warning">This page is for pharmacy staff. Administrators use the review console.</Notice>;
    return <Notice tone="error">{problem.message}</Notice>;
  }
  if (own === undefined) return <p>Loading your pharmacy…</p>;
  if (own === null) {
    return (
      <>
        <p className="mb-4">You have not registered a pharmacy yet. Register it with your license document so an administrator can verify it.</p>
        <Link href="/portal/pharmacy/register" className="pf-btn">
          Register your pharmacy
        </Link>
      </>
    );
  }

  const s = STATUS[own.verificationStatus];
  const publicAccessibility = own.accessibilityReviewed === null ? 'No information is shown yet (not reviewed)' : word[own.accessibilityReviewed];
  return (
    <div>
      <h2 className="mb-2 text-xl font-bold">{own.name}</h2>
      <StatusText label="Verification status" value={s.label} tone={s.tone} testId="verification-status">
        {s.text}
      </StatusText>
      {own.latestRejectionReason ? (
        <div className="mt-3">
          <Notice tone="error" testId="rejection-reason">
            <strong>Reason from the administrator:</strong> {own.latestRejectionReason}
          </Notice>
        </div>
      ) : null}
      <div className="mt-3" data-testid="location-status">
        {own.locationStatus === 'confirmed' ? <p className="m-0">Address status: <strong>Address confirmed</strong>.</p> : null}
        {own.locationStatus === 'not_yet_confirmed' ? (
          <Notice tone="warning">
            <strong>Address still being confirmed.</strong> The address service could not be reached. Verification may take longer. We keep trying automatically.
          </Notice>
        ) : null}
        {own.locationStatus === 'no_match' ? (
          <Notice tone="error">
            <strong>Address not found, please correct it.</strong> We could not match the address you gave.
          </Notice>
        ) : null}
        {own.canCorrectAddress ? (
          <p className="mt-2">
            <Link href="/portal/pharmacy/correct-address">Correct the address</Link>
          </p>
        ) : null}
      </div>
      <dl className="mt-4 grid gap-1">
        <div>
          <dt className="inline font-semibold">Address: </dt>
          <dd className="inline">
            {own.address.line1}, {own.address.city}, {own.address.state} {own.address.postalCode}
          </dd>
        </div>
        <div>
          <dt className="inline font-semibold">Phone: </dt>
          <dd className="inline">{own.phone}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">License number: </dt>
          <dd className="inline">{own.licenseNumber}</dd>
        </div>
        {own.documentId ? (
          <div>
            <dt className="inline font-semibold">License document: </dt>
            <dd className="inline">
              <a href={`/api/pharmacy/documents/${own.documentId}`} download>
                Download your license document
              </a>
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="inline font-semibold">Wheelchair accessible (your answer): </dt>
          <dd className="inline" data-testid="accessibility-claimed">{word[own.accessibilityClaimed]}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">Wheelchair accessible (shown to the public): </dt>
          <dd className="inline" data-testid="accessibility-public">{publicAccessibility}</dd>
        </div>
      </dl>
      <p className="mt-4 flex flex-wrap gap-3">
        {own.canEdit ? (
          <Link href="/portal/pharmacy/edit" className="pf-btn pf-btn-secondary">
            Edit contact details or accessibility
          </Link>
        ) : null}
        <Link href="/portal/pharmacy/data" className="pf-btn pf-btn-secondary">
          Manage stock and prices
        </Link>
        {own.canResubmit ? (
          <Link href="/portal/pharmacy/resubmit" className="pf-btn">
            Correct details and resubmit
          </Link>
        ) : null}
      </p>
      {own.accessibilityChangeUnderReview ? (
        <div className="mt-3" data-testid="accessibility-under-review">
          <Notice tone="warning">
            <strong>Accessibility change under review.</strong> You asked for “{own.accessibilityPendingValue ? word[own.accessibilityPendingValue] : ''}”. Consumers keep seeing the last reviewed value until an administrator approves the change.
          </Notice>
        </div>
      ) : null}
    </div>
  );
}
