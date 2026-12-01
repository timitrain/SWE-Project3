import type { FeedSettings } from '@/data/db/entities';

/**
 * What staff see of their feed settings. The access key is never returned: only a mask and its last four
 * characters (FR-012a). Cites data-model.md FeedSettings.credentialLast4, FeedSettings.enabled,
 * FeedSettings.lastTest, FeedSettings.lastPull, FeedSettings.nextPullAt.
 */
export interface FeedStateView {
  configured: boolean;
  address: string | null;
  intervalMinutes: number | null;
  credentialHint: string | null;
  enabled: boolean;
  testOutcome: 'passed' | 'refused' | 'unavailable' | null;
  lastPull: { at: string; outcome: 'succeeded' | 'failed' | 'non_conforming'; importId: string | null } | null;
  nextPullAt: string | null;
  message: string | null;
}

export function toFeedView(s: FeedSettings | null, message: string | null = null): FeedStateView {
  if (!s) {
    return { configured: false, address: null, intervalMinutes: null, credentialHint: null, enabled: false, testOutcome: null, lastPull: null, nextPullAt: null, message };
  }
  return {
    configured: true,
    address: s.address,
    intervalMinutes: s.intervalMinutes,
    credentialHint: s.credentialLast4 ? `${'•'.repeat(8)}${s.credentialLast4}` : null,
    enabled: s.enabled,
    testOutcome: s.lastTest?.outcome ?? null,
    lastPull: s.lastPull ? { at: s.lastPull.at.toISOString(), outcome: s.lastPull.outcome, importId: s.lastPull.importId } : null,
    nextPullAt: s.nextPullAt ? s.nextPullAt.toISOString() : null,
    message,
  };
}
