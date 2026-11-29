'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api-client';
import { Notice } from '../components/StatusText';

type Mode = 'none' | 'unavailable' | 'slow';
const ADAPTERS: Array<{ id: 'email' | 'license-check' | 'geocoding'; label: string }> = [
  { id: 'email', label: 'Email service' },
  { id: 'license-check', label: 'Licensing registry' },
  { id: 'geocoding', label: 'Address (geocoding) service' },
];

/** Demo controls (DEMO_MODE only): clock, mock adapter faults, run jobs, reset data. */
export function DemoControls() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [now, setNow] = useState<string>('');
  const [faults, setFaults] = useState<Record<string, Mode>>({});
  const [status, setStatus] = useState<string>('');

  const fetchState = useCallback(async () => {
    const c = await api<{ now: string }>('/api/demo/clock');
    const f = await api<{ faults: Record<string, Mode> }>('/api/demo/faults');
    return { now: c.now, faults: f.faults };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchState()
      .then((s) => {
        if (cancelled) return;
        setNow(s.now);
        setFaults(s.faults);
        setEnabled(true);
      })
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 404) setEnabled(false);
        else setStatus('Could not load the demo controls.');
      });
    return () => {
      cancelled = true;
    };
  }, [fetchState]);

  async function advance(minutes: number) {
    const r = await api<{ now: string }>('/api/demo/clock', { method: 'POST', json: { advanceMinutes: minutes } });
    setNow(r.now);
    setStatus(`Clock advanced by ${minutes} minutes.`);
  }

  async function setFault(adapter: string, mode: Mode) {
    const r = await api<{ faults: Record<string, Mode> }>('/api/demo/faults', { method: 'POST', json: { adapter, mode } });
    setFaults(r.faults);
    setStatus(`${adapter} is now: ${mode === 'none' ? 'working normally' : mode}.`);
  }

  async function runJobs() {
    const r = await api<{ results: Array<{ job: string; ok: boolean; summary: Record<string, unknown> }> }>('/api/demo/jobs/run', { method: 'POST' });
    setStatus(`Jobs run: ${r.results.map((j) => `${j.job} ${j.ok ? 'finished' : 'failed'} ${JSON.stringify(j.summary)}`).join('; ')}`);
  }

  async function reset() {
    await api('/api/demo/reset', { method: 'POST' });
    const s = await fetchState();
    setNow(s.now);
    setFaults(s.faults);
    setStatus('Demo data reset to the seed.');
  }

  if (enabled === null) return <p>Loading demo controls…</p>;
  if (!enabled) return <Notice tone="warning">Demo mode is off, so these controls are not available.</Notice>;

  return (
    <div>
      <p aria-live="polite" role="status" className="mb-4 min-h-6" data-testid="demo-status">
        {status}
      </p>
      <section aria-labelledby="clock-h" className="pf-card mb-4">
        <h2 id="clock-h" className="mb-2 text-lg font-bold">
          Demo clock
        </h2>
        <p>
          Current demo time: <strong data-testid="demo-now">{now}</strong>
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {[16, 60, 25 * 60].map((m) => (
            <button key={m} type="button" className="pf-btn pf-btn-secondary" onClick={() => void advance(m)}>
              Advance {m >= 60 ? `${m / 60} hours` : `${m} minutes`}
            </button>
          ))}
        </div>
      </section>
      <section aria-labelledby="faults-h" className="pf-card mb-4">
        <h2 id="faults-h" className="mb-2 text-lg font-bold">
          Simulated outside systems
        </h2>
        {ADAPTERS.map((a) => (
          <div key={a.id} className="mb-3">
            <label htmlFor={`fault-${a.id}`} className="mb-1 block font-semibold">
              {a.label}
            </label>
            <select id={`fault-${a.id}`} className="pf-input max-w-xs" value={faults[a.id] ?? 'none'} onChange={(e) => void setFault(a.id, e.target.value as Mode)}>
              <option value="none">Working normally</option>
              <option value="unavailable">Unavailable</option>
              <option value="slow">Too slow (times out)</option>
            </select>
          </div>
        ))}
      </section>
      <section aria-labelledby="jobs-h" className="pf-card mb-4">
        <h2 id="jobs-h" className="mb-2 text-lg font-bold">
          Background jobs and data
        </h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="pf-btn" onClick={() => void runJobs()}>
            Run scheduled jobs now
          </button>
          <button type="button" className="pf-btn pf-btn-danger" onClick={() => void reset()}>
            Reset demo data
          </button>
        </div>
      </section>
    </div>
  );
}
