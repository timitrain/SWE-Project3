'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from './api-client';
import { Notice } from './components/StatusText';

/** The staff member's own pharmacy as returned by GET /api/pharmacy. */
export interface Own {
  id: string;
  name: string;
  phone: string;
  contactEmail: string | null;
  address: { line1: string; city: string; state: string; postalCode: string };
  licenseNumber: string;
  locationStatus: 'confirmed' | 'not_yet_confirmed' | 'no_match';
  accessibilityClaimed: 'yes' | 'no' | 'unknown';
  accessibilityReviewed: 'yes' | 'no' | 'unknown' | null;
  accessibilityChangeUnderReview: boolean;
  accessibilityPendingValue: 'yes' | 'no' | 'unknown' | null;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  latestRejectionReason: string | null;
  liveToConsumers: boolean;
  documentId: string | null;
  canResubmit: boolean;
  canCorrectAddress: boolean;
  canEdit: boolean;
}

/** Loads the caller's pharmacy and renders `children` with it, or an explanatory notice in words. */
export function OwnPharmacyGate({ children, need }: { children: (own: Own) => ReactNode; need?: 'canEdit' | 'canResubmit' | 'canCorrectAddress' }) {
  const [own, setOwn] = useState<Own | null | undefined>(undefined);
  const [problem, setProblem] = useState<{ status: number; message: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ pharmacy: Own | null }>('/api/pharmacy')
      .then((r) => !cancelled && setOwn(r.pharmacy))
      .catch((e) => !cancelled && setProblem(e instanceof ApiError ? { status: e.status, message: e.message } : { status: 0, message: 'Something went wrong.' }));
    return () => {
      cancelled = true;
    };
  }, []);

  if (problem) {
    if (problem.status === 401) {
      return (
        <Notice tone="warning">
          Please <Link href="/portal/login">log in</Link> first.
        </Notice>
      );
    }
    if (problem.status === 403) return <Notice tone="warning">This page is for pharmacy staff.</Notice>;
    return <Notice tone="error">{problem.message}</Notice>;
  }
  if (own === undefined) return <p>Loading your pharmacy…</p>;
  if (own === null) {
    return (
      <Notice tone="warning">
        You have not registered a pharmacy yet. <Link href="/portal/pharmacy/register">Register your pharmacy</Link>.
      </Notice>
    );
  }
  if (need && !own[need]) {
    return (
      <Notice tone="warning">
        This is not available for your pharmacy right now. <Link href="/portal/pharmacy">Back to your pharmacy</Link>.
      </Notice>
    );
  }
  return <>{children(own)}</>;
}
