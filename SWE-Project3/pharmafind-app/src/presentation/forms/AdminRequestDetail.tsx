'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api-client';
import { ErrorSummary } from '../components/ErrorSummary';
import { TextAreaField } from '../components/FormField';
import { Notice, StatusText, type Tone } from '../components/StatusText';
import { useApiForm } from '../useApiForm';
import { ACCESSIBILITY_WORDS, KIND_WORDS, LOCATION_WORDS, REGISTRY_WORDS, STATUS_WORDS } from './adminWords';

interface Details {
  id: string;
  pharmacyId: string;
  pharmacyName: string;
  kind: string;
  status: string;
  submittedAt: string;
  submission: { name: string; phone: string; contactEmail: string | null; address: { line1: string; city: string; state: string; postalCode: string }; licenseNumber: string; accessibility: string };
  currentReviewedAccessibility: string | null;
  requestedAccessibility: string | null;
  locationStatus: string;
  pharmacyStatus: string;
  registryResult: string | null;
  documentAvailable: boolean;
  decidedAt: string | null;
  reason: string | null;
  overrideReason: string | null;
  approveBlockedReason: string | null;
  overrideRequired: boolean;
  history: Array<{ id: string; kind: string; status: string; submittedAt: string; decidedAt: string | null; reason: string | null }>;
}

const registryTone = (r: string | null): Tone => (r === 'found' ? 'success' : r === null ? 'neutral' : 'warning');

/** Review screen: details, registry result, document, decision and revocation (FR-015 to FR-018). */
export function AdminRequestDetail({ requestId }: { requestId: string }) {
  const [d, setD] = useState<Details | null>(null);
  const [problem, setProblem] = useState<{ status: number; message: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const decisionForm = useApiForm();
  const revokeForm = useApiForm();
  const [decision, setDecision] = useState<'approve' | 'reject' | ''>('');
  const [reason, setReason] = useState('');
  const [override, setOverride] = useState('');
  const [revokeReason, setRevokeReason] = useState('');

  useEffect(() => {
    let cancelled = false;
    api<Details>(`/api/admin/requests/${requestId}`)
      .then((r) => !cancelled && setD(r))
      .catch((e) => !cancelled && setProblem(e instanceof ApiError ? { status: e.status, message: e.message } : { status: 0, message: 'Something went wrong.' }));
    return () => {
      cancelled = true;
    };
  }, [requestId]);

  if (problem) {
    if (problem.status === 401) {
      return (
        <Notice tone="warning">
          Please <Link href="/admin/login">log in as an administrator</Link>.
        </Notice>
      );
    }
    if (problem.status === 403) return <Notice tone="warning">This page is for administrators.</Notice>;
    if (problem.status === 404) return <Notice tone="warning">That request could not be found.</Notice>;
    return <Notice tone="error">{problem.message}</Notice>;
  }
  if (!d) return <p>Loading the request…</p>;

  const pending = d.status === 'pending';
  const canRevoke = d.pharmacyStatus === 'verified' && d.status === 'approved' && d.kind !== 'accessibility_change';
  const a = d.submission.address;

  async function submitDecision(e: React.FormEvent) {
    e.preventDefault();
    if (!d) return;
    if (!decision) {
      decisionForm.setFields({ decision: 'Choose approve or reject.' });
      return;
    }
    await decisionForm.run(async () => {
      const body: Record<string, string> = { decision };
      if (reason.trim()) body.reason = reason.trim();
      if (override.trim()) body.overrideReason = override.trim();
      const updated = await api<Details>(`/api/admin/requests/${d.id}/decision`, { method: 'POST', json: body });
      setD(updated);
      setDone(decision === 'approve' ? 'The request was approved.' : 'The request was rejected.');
    });
  }

  async function submitRevoke(e: React.FormEvent) {
    e.preventDefault();
    if (!d) return;
    await revokeForm.run(async () => {
      await api(`/api/admin/pharmacies/${d.pharmacyId}/revoke`, { method: 'POST', json: { reason: revokeReason.trim() } });
      const fresh = await api<Details>(`/api/admin/requests/${d.id}`);
      setD(fresh);
      setDone('The pharmacy was revoked and is no longer shown to consumers.');
    });
  }

  return (
    <div>
      {done ? (
        <div className="mb-4" data-testid="decision-done">
          <Notice tone="success">{done}</Notice>
        </div>
      ) : null}
      <p className="mb-2">
        <Link href="/admin/requests">Back to all requests</Link>
      </p>
      <h2 className="mb-2 text-xl font-bold">{d.pharmacyName}</h2>
      <StatusText label="Request" value={`${KIND_WORDS[d.kind] ?? d.kind}: ${STATUS_WORDS[d.status] ?? d.status}`} tone={pending ? 'warning' : d.status === 'approved' ? 'success' : 'error'} testId="request-status">
        Pharmacy status: {d.pharmacyStatus === 'verified' ? 'Verified' : d.pharmacyStatus === 'pending' ? 'Pending' : 'Rejected'}.
        {d.reason ? <> Reason given: {d.reason}</> : null}
        {d.overrideReason ? <> Override reason: {d.overrideReason}</> : null}
      </StatusText>

      <section aria-labelledby="details-h" className="mt-4">
        <h3 id="details-h" className="mb-1 text-lg font-bold">Registration details</h3>
        <dl className="grid gap-1">
          <div><dt className="inline font-semibold">Phone: </dt><dd className="inline">{d.submission.phone}</dd></div>
          <div><dt className="inline font-semibold">Address: </dt><dd className="inline">{a.line1}, {a.city}, {a.state} {a.postalCode}</dd></div>
          <div><dt className="inline font-semibold">License number: </dt><dd className="inline">{d.submission.licenseNumber}</dd></div>
          <div><dt className="inline font-semibold">Submitted: </dt><dd className="inline">{new Date(d.submittedAt).toLocaleString()}</dd></div>
        </dl>
      </section>

      <section aria-labelledby="loc-h" className="mt-4">
        <h3 id="loc-h" className="mb-1 text-lg font-bold">Location</h3>
        <StatusText label="Location status" value={LOCATION_WORDS[d.locationStatus] ?? d.locationStatus} tone={d.locationStatus === 'confirmed' ? 'success' : 'warning'} testId="location-status" />
      </section>

      <section aria-labelledby="acc-h" className="mt-4">
        <h3 id="acc-h" className="mb-1 text-lg font-bold">Wheelchair accessibility (to review)</h3>
        {d.kind === 'accessibility_change' ? (
          <p className="m-0" data-testid="accessibility-review">
            Current reviewed value: <strong>{d.currentReviewedAccessibility ? ACCESSIBILITY_WORDS[d.currentReviewedAccessibility] : 'None yet'}</strong>. Requested new value:{' '}
            <strong>{d.requestedAccessibility ? ACCESSIBILITY_WORDS[d.requestedAccessibility] : 'None'}</strong>.
          </p>
        ) : (
          <p className="m-0" data-testid="accessibility-review">
            Answer given by the pharmacy: <strong>{ACCESSIBILITY_WORDS[d.submission.accessibility] ?? d.submission.accessibility}</strong>. Approving this request also approves this answer for the public.
          </p>
        )}
      </section>

      {d.kind !== 'accessibility_change' ? (
        <section aria-labelledby="reg-h" className="mt-4">
          <h3 id="reg-h" className="mb-1 text-lg font-bold">Licensing registry</h3>
          <StatusText label="Registry result" value={d.registryResult ? (REGISTRY_WORDS[d.registryResult] ?? d.registryResult) : 'Not checked yet'} tone={registryTone(d.registryResult)} testId="registry-result" />
        </section>
      ) : null}

      <section aria-labelledby="doc-h" className="mt-4">
        <h3 id="doc-h" className="mb-1 text-lg font-bold">License document</h3>
        {d.documentAvailable ? (
          <p className="m-0">
            <a href={`/api/admin/requests/${d.id}/document`} download>
              Download the license document
            </a>
          </p>
        ) : (
          <p className="m-0">This request has no document.</p>
        )}
      </section>

      {d.history.length > 0 ? (
        <section aria-labelledby="hist-h" className="mt-4">
          <h3 id="hist-h" className="mb-1 text-lg font-bold">Earlier requests for this pharmacy</h3>
          <ul className="m-0 list-disc pl-5" data-testid="history">
            {d.history.map((h) => (
              <li key={h.id}>
                {KIND_WORDS[h.kind] ?? h.kind} on {new Date(h.submittedAt).toLocaleDateString()}: {STATUS_WORDS[h.status] ?? h.status}
                {h.reason ? `. Reason: ${h.reason}` : ''}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {pending ? (
        <form onSubmit={submitDecision} noValidate className="pf-card mt-6" aria-labelledby="decision-h">
          <h3 id="decision-h" className="mb-2 text-lg font-bold">Your decision</h3>
          <ErrorSummary items={decisionForm.summary} />
          {d.approveBlockedReason ? (
            <div className="mb-3" data-testid="approve-blocked">
              <Notice tone="warning">{d.approveBlockedReason}</Notice>
            </div>
          ) : null}
          <fieldset className="mb-3 border-0 p-0">
            <legend className="mb-1 font-semibold">Decision</legend>
            <div className="mb-1">
              <input type="radio" id="decision-approve" name="decision" value="approve" checked={decision === 'approve'} disabled={Boolean(d.approveBlockedReason)} onChange={() => setDecision('approve')} />{' '}
              <label htmlFor="decision-approve">Approve{d.approveBlockedReason ? ' (not available)' : ''}</label>
            </div>
            <div>
              <input type="radio" id="decision-reject" name="decision" value="reject" checked={decision === 'reject'} onChange={() => setDecision('reject')} />{' '}
              <label htmlFor="decision-reject">Reject</label>
            </div>
            {decisionForm.fields.decision ? <p id="decision-error" className="mt-1 font-semibold text-pf-danger">Error: {decisionForm.fields.decision}</p> : null}
          </fieldset>
          {decision === 'reject' ? (
            <TextAreaField id="reason" label="Reason for rejecting" required hint="The pharmacy sees this reason." value={reason} onChange={(e) => setReason(e.target.value)} error={decisionForm.fields.reason} />
          ) : null}
          {decision === 'approve' && d.overrideRequired ? (
            <TextAreaField
              id="overrideReason"
              label="Reason for approving without a registry match"
              required
              hint="The registry did not confirm this license. Say why you are approving anyway."
              value={override}
              onChange={(e) => setOverride(e.target.value)}
              error={decisionForm.fields.overrideReason}
            />
          ) : null}
          <button type="submit" className="pf-btn" disabled={decisionForm.busy}>
            {decisionForm.busy ? 'Saving…' : 'Record decision'}
          </button>
        </form>
      ) : null}

      {canRevoke ? (
        <form onSubmit={submitRevoke} noValidate className="pf-card mt-6" aria-labelledby="revoke-h">
          <h3 id="revoke-h" className="mb-2 text-lg font-bold">Revoke verification</h3>
          <p className="mb-2">Revoking removes the pharmacy from the public list straight away and tells the pharmacy why.</p>
          <ErrorSummary items={revokeForm.summary} />
          <TextAreaField id="revokeReason" label="Reason for revoking" required value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} error={revokeForm.fields.reason} />
          <button type="submit" className="pf-btn pf-btn-danger" disabled={revokeForm.busy}>
            {revokeForm.busy ? 'Revoking…' : 'Revoke verification'}
          </button>
        </form>
      ) : null}
    </div>
  );
}
