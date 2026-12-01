import type { FeedPuller, PullSummary } from '@/logic/feed/feed-puller';

/** Scheduled job body: pull every enabled feed that is due (FR-014). */
export function pullFeeds(puller: FeedPuller): Promise<PullSummary> {
  return puller.pullDue();
}
