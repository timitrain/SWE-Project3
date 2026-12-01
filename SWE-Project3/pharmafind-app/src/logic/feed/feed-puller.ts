import type { PosFeedAdapter } from '@/data/adapters/pos-feed/port';
import type { FeedPullOutcome, FeedSettings } from '@/data/db/entities';
import type { PharmacyDataAccess, PharmacyScope, UnscopedAccess } from '@/data/db/ports';
import type { FeedImportService } from '@/logic/feed-import/feed-import-service';
import type { ImportCommit } from '@/logic/feed-import/import-commit';
import type { AppConfig } from '@/shared/config';
import type { Clock } from '@/shared/clock';
import { addMinutes } from '@/shared/clock';
import type { IdGenerator } from '@/shared/ids';
import type { Logger } from '@/shared/logger';
import { callAdapter } from '@/shared/timeout';
import type { FeedCredential } from './feed-credential';

/**
 * Scheduled feed pulls (US3, FR-014, FR-015). Each due feed is pulled through the pharmacy's audited system
 * scope and handed to the SAME Feed Import path a staff upload uses, so isolation and validation cannot
 * differ. A failed pull or non-conforming data changes no listing and is recorded for the dashboard.
 * Cites data-model.md FeedSettings.lastPull, FeedSettings.nextPullAt, Import.source, SyncRecord.counts.
 */
export interface PullSummary extends Record<string, unknown> {
  due: number;
  succeeded: number;
  failed: number;
}

export interface PullerDeps {
  unscoped: UnscopedAccess;
  data: PharmacyDataAccess;
  feed: PosFeedAdapter;
  imports: FeedImportService;
  commit: ImportCommit;
  credential: FeedCredential;
  clock: Clock;
  ids: IdGenerator;
  config: AppConfig;
  logger: Logger;
}

export class FeedPuller {
  constructor(private readonly d: PullerDeps) {}

  async pullDue(): Promise<PullSummary> {
    const handle = this.d.unscoped.forActor('system:pull-feeds');
    const due = await handle.listEnabledFeedsDue(this.d.clock.now());
    let succeeded = 0;
    let failed = 0;
    for (const feed of due) {
      const scope = await handle.scopeFor(feed.pharmacyId);
      if (!scope) continue;
      const outcome = await this.pullOne(scope);
      if (outcome === 'succeeded') succeeded++;
      else if (outcome) failed++;
    }
    return { due: due.length, succeeded, failed };
  }

  private async pullOne(scope: PharmacyScope): Promise<FeedPullOutcome | null> {
    const startedAt = this.d.clock.now();
    const settings = await this.d.data.getFeedSettings(scope);
    if (!settings || !settings.enabled) return null;
    let plain: string | null = null;
    if (settings.credentialCipher) {
      try {
        plain = this.d.credential.decrypt(settings.credentialCipher);
      } catch {
        return this.fail(scope, settings, startedAt, 'The stored access key could not be read. Enter the access key again.', 'failed');
      }
    }
    const result = await callAdapter(
      'pos-feed',
      'pullFeed',
      () => this.d.feed.pullFeed({ pharmacyId: scope.pharmacyId, address: settings.address, credential: plain }),
      this.d.config.adapterTimeoutMs,
      this.d.logger,
    );
    if (result.kind === 'unavailable') return this.fail(scope, settings, startedAt, 'The feed could not be reached. Your existing listings were kept.', 'failed');
    if (result.kind === 'no_match') return this.fail(scope, settings, startedAt, 'The feed refused the connection. Your existing listings were kept.', 'failed');

    const out = await this.d.imports.importContent(scope, { source: 'feed', content: result.value.content, fileName: null });
    const outcome: FeedPullOutcome = out.kind === 'failed' ? 'failed' : out.import.countsAsUpdate ? 'succeeded' : 'non_conforming';
    await this.finish(scope, outcome, out.import.id);
    return outcome;
  }

  private async fail(scope: PharmacyScope, _settings: FeedSettings, startedAt: Date, message: string, outcome: FeedPullOutcome): Promise<FeedPullOutcome> {
    const failed = await this.d.commit.recordFailure(scope, { source: 'feed', fileName: null, sizeBytes: 0, totalRows: 0, startedAt }, undefined, message);
    await this.d.data.recordSync(scope, { id: this.d.ids.next('syn'), pharmacyId: scope.pharmacyId, source: 'feed', at: this.d.clock.now(), counts: false, importId: failed.id });
    await this.finish(scope, outcome, failed.id);
    return outcome;
  }

  /** Records the attempt and schedules the next pull (re-reading the settings so a concurrent change is kept). */
  private async finish(scope: PharmacyScope, outcome: FeedPullOutcome, importId: string): Promise<void> {
    const now = this.d.clock.now();
    const current = await this.d.data.getFeedSettings(scope);
    if (!current) return;
    await this.d.data.saveFeedSettings(scope, {
      ...current,
      lastPull: { at: now, outcome, importId },
      nextPullAt: current.enabled ? addMinutes(now, current.intervalMinutes) : null,
      updatedAt: now,
    });
  }
}
