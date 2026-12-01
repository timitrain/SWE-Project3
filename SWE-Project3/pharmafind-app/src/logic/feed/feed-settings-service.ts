import type { FeedSettings, FeedTestOutcome } from '@/data/db/entities';
import type { PharmacyDataAccess, PharmacyScope } from '@/data/db/ports';
import type { PosFeedAdapter } from '@/data/adapters/pos-feed/port';
import type { AppConfig } from '@/shared/config';
import type { Clock } from '@/shared/clock';
import { addMinutes } from '@/shared/clock';
import { notFound, validationError } from '@/shared/errors';
import type { Logger } from '@/shared/logger';
import { callAdapter } from '@/shared/timeout';
import type { FeedCredential } from './feed-credential';
import { toFeedView, type FeedStateView } from './feed-view';

/**
 * Connecting and testing an automatic POS feed (US3, FR-012 to FR-017). The connection is tested before the
 * feed is enabled; a failed test leaves it disabled. A negative answer ("refused") is told apart from an
 * unavailable service (Principle IV): unavailable is never reported as a mistake in the staff member's input.
 * Cites data-model.md FeedSettings.address, FeedSettings.intervalMinutes, FeedSettings.credentialCipher,
 * FeedSettings.credentialLast4, FeedSettings.enabled, FeedSettings.lastTest, FeedSettings.nextPullAt.
 */
export interface ConnectInput {
  address: string;
  intervalMinutes: number;
  /** undefined keeps the stored key; null removes it; a string replaces it. */
  credential?: string | null;
}

export interface ConnectResult {
  enabled: boolean;
  testOutcome: FeedTestOutcome;
  state: FeedStateView;
}

const MESSAGES: Record<FeedTestOutcome, string> = {
  passed: 'Connected. Your feed is enabled and will be pulled automatically.',
  refused: 'The feed refused the connection. Check the feed address and the access key. Your feed is not enabled.',
  unavailable: 'The feed could not be reached right now, so it was not enabled. This is a connection problem, not a mistake in your details. Try again in a few minutes.',
};

/** Rejects non-https addresses, embedded credentials and local or private-network hosts. */
export function validateFeedAddress(address: string): string | null {
  if (address.length === 0) return 'Enter the feed address.';
  if (address.length > 2048) return 'The feed address must be at most 2,048 characters.';
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return 'The feed address is not a valid web address. It looks like https://example.com/feed.';
  }
  if (url.protocol !== 'https:') return 'The feed address must start with https://.';
  if (url.username !== '' || url.password !== '') return 'The feed address must not contain a user name or password. Use the access key field instead.';
  const host = url.hostname.toLowerCase();
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  const [a, b] = v4 ? [Number.parseInt(v4[1] ?? '0', 10), Number.parseInt(v4[2] ?? '0', 10)] : [-1, -1];
  const privateV4 = v4 !== null && (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168));
  const privateV6 = host.startsWith('[') && /^\[(::1?|f[cd][0-9a-f:]*|fe80[0-9a-f:]*)/.test(host);
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || !host.includes('.') || privateV4 || privateV6) {
    return 'The feed address must be a public internet address, not localhost or a private network address.';
  }
  return null;
}

export interface FeedSettingsDeps {
  data: PharmacyDataAccess;
  feed: PosFeedAdapter;
  credential: FeedCredential;
  clock: Clock;
  config: AppConfig;
  logger: Logger;
}

export class FeedSettingsService {
  constructor(private readonly d: FeedSettingsDeps) {}

  async get(scope: PharmacyScope): Promise<FeedStateView> {
    return toFeedView(await this.d.data.getFeedSettings(scope));
  }

  async connect(scope: PharmacyScope, input: ConnectInput): Promise<ConnectResult> {
    const fields: Record<string, string> = {};
    const addressProblem = validateFeedAddress(input.address);
    if (addressProblem) fields.address = addressProblem;
    const { feedMinIntervalMinutes: lo, feedMaxIntervalMinutes: hi } = this.d.config;
    if (!Number.isInteger(input.intervalMinutes) || input.intervalMinutes < lo || input.intervalMinutes > hi) {
      fields.intervalMinutes = `The pull interval must be a whole number of minutes from ${lo} to ${hi}.`;
    }
    if (typeof input.credential === 'string' && (input.credential.length === 0 || input.credential.length > 256)) {
      fields.credential = 'The access key must be 1 to 256 characters, or leave it empty to keep the stored key.';
    }
    if (Object.keys(fields).length > 0) throw validationError('Some details are not valid. Check the highlighted fields.', fields);

    const existing = await this.d.data.getFeedSettings(scope);
    let plain: string | null = null;
    let cipher: string | null;
    let last4: string | null;
    if (typeof input.credential === 'string') {
      plain = input.credential;
      cipher = this.d.credential.encrypt(plain);
      last4 = this.d.credential.last4(plain);
    } else if (input.credential === null) {
      cipher = null;
      last4 = null;
    } else {
      cipher = existing?.credentialCipher ?? null;
      last4 = existing?.credentialLast4 ?? null;
      if (cipher) {
        try {
          plain = this.d.credential.decrypt(cipher);
        } catch {
          plain = null;
        }
      }
    }

    const test = await callAdapter(
      'pos-feed',
      'testConnection',
      () => this.d.feed.testConnection({ pharmacyId: scope.pharmacyId, address: input.address, credential: plain }),
      this.d.config.adapterTimeoutMs,
      this.d.logger,
    );
    const outcome: FeedTestOutcome = test.kind === 'ok' ? 'passed' : test.kind === 'no_match' ? 'refused' : 'unavailable';
    const now = this.d.clock.now();
    const enabled = outcome === 'passed';
    const saved = await this.d.data.saveFeedSettings(scope, {
      pharmacyId: scope.pharmacyId,
      address: input.address,
      intervalMinutes: input.intervalMinutes,
      credentialCipher: cipher,
      credentialLast4: last4,
      enabled,
      lastTest: { at: now, outcome },
      lastPull: existing?.lastPull ?? null,
      nextPullAt: enabled ? now : null,
      updatedAt: now,
    } satisfies FeedSettings);
    return { enabled, testOutcome: outcome, state: toFeedView(saved, MESSAGES[outcome]) };
  }

  async disable(scope: PharmacyScope): Promise<FeedStateView> {
    const existing = await this.d.data.getFeedSettings(scope);
    if (!existing) throw notFound('You have no feed to disable.');
    const saved = await this.d.data.saveFeedSettings(scope, { ...existing, enabled: false, nextPullAt: null, updatedAt: this.d.clock.now() });
    return toFeedView(saved, 'The feed is disabled. No more pulls will run until you connect it again.');
  }

  /** When the next pull after `from` is due (used by the puller). */
  nextPull(from: Date, intervalMinutes: number): Date {
    return addMinutes(from, intervalMinutes);
  }
}
