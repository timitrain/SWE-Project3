import type { AdapterResult } from '@/shared/result';

/**
 * POS Feed Connector port (contracts/adapter-ports.md). One-to-many by construction: every call carries
 * the connection (and so the pharmacy), so one adapter serves every pharmacy (constitution Principle III).
 * `ok` = reached it; `no_match` = the feed answered "no" (unknown address, credential refused);
 * `unavailable` = no answer in time. A pull returns text in Pharmafind's standard CSV format.
 */
export interface FeedConnection {
  pharmacyId: string;
  address: string;
  /** Plain access key, in memory only for the duration of the call; never logged. */
  credential: string | null;
}

export interface PosFeedAdapter {
  testConnection(c: FeedConnection): Promise<AdapterResult<{ reachable: true }>>;
  pullFeed(c: FeedConnection): Promise<AdapterResult<{ content: string }>>;
}
