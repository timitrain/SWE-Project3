'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '../api-client';
import { Notice, StatusText } from '../components/StatusText';
import { OwnPharmacyGate } from '../ownPharmacy';
import { ImportSummary, type ImportSummaryData } from './ImportSummary';

interface DashboardData {
  pharmacyId: string;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  freshness: { state: 'fresh' | 'out_of_date' | 'never_updated_since_verified' | 'not_verified'; referenceTime: string | null; source: 'manual' | 'csv' | 'feed' | null; staleAfterHours: number; text: string };
  feed: { configured: boolean; enabled: boolean; address: string | null; lastPull: { at: string; outcome: 'succeeded' | 'failed' | 'non_conforming' } | null };
  latestCsvImport: ImportSummaryData | null;
  latestFeedImport: ImportSummaryData | null;
  latestFailedCsvImport: ImportSummaryData | null;
  latestFailedFeedImport: ImportSummaryData | null;
}

const SOURCE = { manual: 'manual entry', csv: 'CSV upload', feed: 'automatic feed' } as const;
const STATE_LABEL = { fresh: 'Fresh', out_of_date: 'Out of date', never_updated_since_verified: 'No update yet', not_verified: 'Not verified' } as const;
const PULL = { succeeded: 'Succeeded', failed: 'Failed', non_conforming: 'Failed: the feed data was not in the standard format' } as const;

function DashboardView({ d }: { d: DashboardData }) {
  const f = d.freshness;
  const tone = f.state === 'fresh' ? 'success' : f.state === 'out_of_date' ? 'warning' : 'neutral';
  return (
    <div>
      <section aria-labelledby="fresh-h" className="mb-6">
        <h2 id="fresh-h" className="mb-2 text-xl font-bold">
          Last successful update
        </h2>
        <StatusText label="Data status" value={STATE_LABEL[f.state]} tone={tone} testId="freshness">
          <p className="m-0" data-testid="freshness-text">
            {f.text}
          </p>
        </StatusText>
        <p className="mt-2" data-testid="last-update">
          {f.referenceTime ? (
            <>
              {f.source ? 'Last successful update' : 'Counted from verification'}: <strong>{new Date(f.referenceTime).toLocaleString()}</strong>
              {f.source ? <> by {SOURCE[f.source]}</> : null}.
            </>
          ) : (
            'No successful update yet.'
          )}
        </p>
        <p>
          A manual save that changed data, an accepted CSV file or an accepted feed pull counts as an update. Rejected files and failed pulls do not.{' '}
          <Link href="/portal/pharmacy/preview">See how your listings look to consumers</Link>.
        </p>
      </section>

      <section aria-labelledby="feed-h" className="mb-6">
        <h2 id="feed-h" className="mb-2 text-xl font-bold">
          Automatic feed
        </h2>
        {!d.feed.configured ? (
          <p>
            No automatic feed is connected. <Link href="/portal/pharmacy/feed">Connect a feed</Link>.
          </p>
        ) : (
          <StatusText label="Feed" value={d.feed.enabled ? 'Connected' : 'Disabled'} tone={d.feed.enabled ? 'success' : 'neutral'} testId="feed-status">
            {d.feed.lastPull ? (
              <p className="m-0" data-testid="feed-attempt">
                Latest feed attempt: <strong>{PULL[d.feed.lastPull.outcome]}</strong> on {new Date(d.feed.lastPull.at).toLocaleString()}.
              </p>
            ) : (
              <p className="m-0" data-testid="feed-attempt">
                No feed pull has run yet.
              </p>
            )}
          </StatusText>
        )}
      </section>

      <section aria-labelledby="imports-h" className="mb-6">
        <h2 id="imports-h" className="mb-2 text-xl font-bold">
          Latest import summaries
        </h2>
        {!d.latestCsvImport && !d.latestFeedImport && !d.latestFailedCsvImport && !d.latestFailedFeedImport ? (
          <p>
            No CSV upload or feed pull has finished yet. <Link href="/portal/pharmacy/imports">Upload a CSV file</Link>.
          </p>
        ) : null}
        {d.latestFailedCsvImport ? <ImportSummary heading="Latest CSV upload that failed" summary={d.latestFailedCsvImport} /> : null}
        {d.latestCsvImport ? <ImportSummary heading="Latest finished CSV upload" summary={d.latestCsvImport} /> : null}
        {d.latestFailedFeedImport ? <ImportSummary heading="Latest feed pull that failed" summary={d.latestFailedFeedImport} /> : null}
        {d.latestFeedImport ? <ImportSummary heading="Latest finished feed pull" summary={d.latestFeedImport} /> : null}
        <p className="text-sm text-pf-muted">Only the latest of each is kept: the next import from the same source replaces it. Files are never stored.</p>
      </section>
    </div>
  );
}

function Loader() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api<DashboardData>('/api/pharmacy/dashboard')
      .then((r) => !cancelled && setData(r))
      .catch(() => !cancelled && setProblem('The dashboard could not be loaded. Please try again.'));
    return () => {
      cancelled = true;
    };
  }, []);
  if (problem) return <Notice tone="error">{problem}</Notice>;
  if (!data) return <p>Loading your dashboard…</p>;
  return <DashboardView d={data} />;
}

export function DashboardScreen() {
  return <OwnPharmacyGate>{() => <Loader />}</OwnPharmacyGate>;
}
