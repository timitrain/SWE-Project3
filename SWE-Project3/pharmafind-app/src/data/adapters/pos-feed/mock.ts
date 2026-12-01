import { noMatch, ok, unavailable, type AdapterResult } from '@/shared/result';
import type { FaultInjector } from '../fault-injection';
import { FEED_ADDRESS_PREFIX, FEED_BAD_ROWS, FEED_BEHAVIOURS, FEED_GOOD_ROWS } from './fixtures';
import type { FeedConnection, PosFeedAdapter } from './port';

function behaviourOf(address: string): string | null {
  if (!address.startsWith(FEED_ADDRESS_PREFIX)) return null;
  return FEED_BEHAVIOURS[address.slice(FEED_ADDRESS_PREFIX.length)] ?? null;
}

const csv = (header: string, rows: string[]) => `${header}\n${rows.join('\n')}\n`;

/**
 * Mock POS Feed Connector (plan T007): demo addresses that generate standard-format CSV for the connecting
 * pharmacy. The credential is never echoed back or logged. Fault modes apply to every address.
 * `setOverride` lets tests serve exact content for one address.
 */
export class MockPosFeedAdapter implements PosFeedAdapter {
  private overrides = new Map<string, string>();

  constructor(private readonly faults: FaultInjector) {}

  setOverride(address: string, content: string | null): void {
    if (content === null) this.overrides.delete(address);
    else this.overrides.set(address, content);
  }

  reset(): void {
    this.overrides.clear();
  }

  private async reachable(c: FeedConnection): Promise<AdapterResult<string>> {
    try {
      await this.faults.apply('pos-feed');
    } catch {
      return unavailable('failure');
    }
    const behaviour = behaviourOf(c.address);
    if (behaviour === null) return noMatch();
    if (behaviour === 'silent') return unavailable('timeout');
    if (behaviour === 'refuses') return noMatch();
    return ok(behaviour);
  }

  async testConnection(c: FeedConnection): Promise<AdapterResult<{ reachable: true }>> {
    const r = await this.reachable(c);
    return r.kind === 'ok' ? ok({ reachable: true }) : r;
  }

  async pullFeed(c: FeedConnection): Promise<AdapterResult<{ content: string }>> {
    const r = await this.reachable(c);
    if (r.kind !== 'ok') return r;
    const override = this.overrides.get(c.address);
    if (override !== undefined) return ok({ content: override });
    const header = 'catalog_id,stock,price,pharmacy_id';
    if (r.value === 'wrong-header') return ok({ content: csv('sku,qty,cost', ['PF-000101,1,1.00']) });
    const rows = r.value === 'bad-rows' ? FEED_BAD_ROWS : FEED_GOOD_ROWS;
    return ok({ content: csv(header, rows.map(([id, stock, price]) => `${id},${stock},${price},${c.pharmacyId}`)) });
  }
}
