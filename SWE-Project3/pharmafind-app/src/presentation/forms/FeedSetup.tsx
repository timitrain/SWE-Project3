'use client';

import { useEffect, useState } from 'react';
import { api, ApiError } from '../api-client';
import { ErrorSummary } from '../components/ErrorSummary';
import { TextField } from '../components/FormField';
import { Notice, StatusText } from '../components/StatusText';
import { OwnPharmacyGate } from '../ownPharmacy';
import { useApiForm } from '../useApiForm';

interface FeedState {
  configured: boolean;
  address: string | null;
  intervalMinutes: number | null;
  credentialHint: string | null;
  enabled: boolean;
  testOutcome: 'passed' | 'refused' | 'unavailable' | null;
  lastPull: { at: string; outcome: 'succeeded' | 'failed' | 'non_conforming' } | null;
  nextPullAt: string | null;
  message: string | null;
}

const TEST = {
  passed: 'Connected',
  refused: 'The feed refused the connection',
  unavailable: 'The feed could not be reached',
} as const;
const FAIL = {
  refused: 'The feed refused the connection. Check the feed address and the access key. Your feed is not enabled.',
  unavailable: 'The feed could not be reached right now, so it was not enabled. This is a connection problem, not a mistake in your details. Try again in a few minutes.',
  passed: 'Connected.',
} as const;
const PULL = { succeeded: 'Succeeded', failed: 'Failed', non_conforming: 'Failed: the feed data was not in the standard format' } as const;

/** Automatic feed setup (US3): the connection is tested first and the feed is enabled only if the test passes. */
function Setup() {
  const [state, setState] = useState<FeedState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [address, setAddress] = useState('');
  const [interval, setInterval] = useState('60');
  const [credential, setCredential] = useState('');
  const [removeKey, setRemoveKey] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const form = useApiForm();

  useEffect(() => {
    let cancelled = false;
    api<FeedState>('/api/pharmacy/feed')
      .then((s) => {
        if (cancelled) return;
        setState(s);
        if (s.address) setAddress(s.address);
        if (s.intervalMinutes) setInterval(String(s.intervalMinutes));
      })
      .catch(() => !cancelled && setLoadError('Your feed settings could not be loaded. Please try again.'));
    return () => {
      cancelled = true;
    };
  }, []);

  async function connect() {
    setResult(null);
    const minutes = /^[0-9]{1,6}$/.test(interval.trim()) ? Number.parseInt(interval.trim(), 10) : Number.NaN;
    if (Number.isNaN(minutes)) {
      form.setFields({ intervalMinutes: 'The pull interval must be a whole number of minutes.' });
      return;
    }
    await form.run(async () => {
      const json: Record<string, unknown> = { address: address.trim(), intervalMinutes: minutes };
      if (removeKey) json.credential = null;
      else if (credential !== '') json.credential = credential;
      try {
        const s = await api<FeedState>('/api/pharmacy/feed', { method: 'PUT', json });
        setState(s);
        setResult({ ok: true, text: s.message ?? 'Connected.' });
        setCredential('');
        setRemoveKey(false);
      } catch (e) {
        // 422 with a state body means "tested, not enabled"; validation errors are handled by the form
        if (e instanceof ApiError && e.status === 422 && Object.keys(e.fields).length === 0) {
          const s = await api<FeedState>('/api/pharmacy/feed');
          setState(s);
          setResult({ ok: false, text: s.testOutcome ? FAIL[s.testOutcome] : e.message });
          return;
        }
        throw e;
      }
    });
  }

  async function disable() {
    await form.run(async () => {
      const s = await api<FeedState>('/api/pharmacy/feed', { method: 'DELETE' });
      setState(s);
      setResult({ ok: true, text: s.message ?? 'The feed is disabled.' });
    });
  }

  if (loadError) return <Notice tone="error">{loadError}</Notice>;
  if (!state) return <p>Loading your feed settings…</p>;

  return (
    <div>
      <ErrorSummary items={form.summary} />
      {state.configured ? (
        <section aria-labelledby="feed-state-h" className="mb-6">
          <h2 id="feed-state-h" className="mb-2 text-xl font-bold">
            Current feed
          </h2>
          <StatusText label="Feed" value={state.enabled ? 'Connected and enabled' : 'Disabled'} tone={state.enabled ? 'success' : 'warning'} testId="feed-state">
            <p className="m-0">Address: {state.address}</p>
            <p className="m-0">Pull every {state.intervalMinutes} minutes.</p>
            <p className="m-0">Access key: {state.credentialHint ?? 'none stored'} (the key is never shown again in full).</p>
            {state.testOutcome ? <p className="m-0">Latest connection test: {TEST[state.testOutcome]}.</p> : null}
            <p className="m-0" data-testid="feed-last-pull">
              {state.lastPull ? `Latest pull: ${PULL[state.lastPull.outcome]} on ${new Date(state.lastPull.at).toLocaleString()}.` : 'No pull has run yet.'}
            </p>
          </StatusText>
          {state.enabled ? (
            <p className="mt-3">
              <button type="button" className="pf-btn pf-btn-secondary" onClick={() => void disable()} disabled={form.busy}>
                Disable the feed
              </button>
            </p>
          ) : null}
        </section>
      ) : (
        <p className="mb-4">No automatic feed is connected yet.</p>
      )}

      <section aria-labelledby="connect-h" className="pf-card mb-6">
        <h2 id="connect-h" className="mb-2 text-lg font-bold">
          {state.configured ? 'Change the feed settings' : 'Connect an automatic feed'}
        </h2>
        <p className="mb-3">The connection is tested first. The feed is enabled only if the test works. Changed settings are tested again.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void connect();
          }}
          noValidate
        >
          <TextField
            id="address"
            label="Feed address"
            hint="The https:// address your point-of-sale system serves the Pharmafind CSV from. For the demo try https://pos.demo/feeds/lakeside."
            required
            value={address}
            error={form.fields.address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <TextField
            id="intervalMinutes"
            label="Pull interval in minutes"
            hint="From 15 minutes to 1440 minutes (24 hours)."
            inputMode="numeric"
            required
            value={interval}
            error={form.fields.intervalMinutes}
            onChange={(e) => setInterval(e.target.value)}
          />
          <TextField
            id="credential"
            label="Access key (optional)"
            hint={state.credentialHint ? `A key ending ${state.credentialHint.slice(-4)} is stored. Leave this empty to keep it.` : 'Stored encrypted. It is never shown again in full.'}
            type="password"
            autoComplete="off"
            value={credential}
            error={form.fields.credential}
            onChange={(e) => setCredential(e.target.value)}
          />
          {state.credentialHint ? (
            <div className="mb-4">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={removeKey} onChange={(e) => setRemoveKey(e.target.checked)} />
                Remove the stored access key
              </label>
            </div>
          ) : null}
          <button type="submit" className="pf-btn" disabled={form.busy}>
            Test the connection and save
          </button>
        </form>
        <div aria-live="polite" role="status" className="mt-3 min-h-6" data-testid="feed-result">
          {form.busy ? 'Testing the connection…' : null}
          {result ? <Notice tone={result.ok ? 'success' : 'error'}>{result.text}</Notice> : null}
        </div>
      </section>
    </div>
  );
}

export function FeedSetupScreen() {
  return <OwnPharmacyGate>{() => <Setup />}</OwnPharmacyGate>;
}
