/**
 * Per-adapter fault injection for mocks (plan T029, research R-06). Lets the demo and the tests switch
 * a mock adapter to `unavailable` or `slow` (slower than the adapter timeout) on demand.
 */
export type FaultMode = 'none' | 'unavailable' | 'slow';
export type AdapterName = 'email' | 'license-check' | 'geocoding' | 'drug-reference' | 'pos-feed' | 'directions';
export const ADAPTER_NAMES: AdapterName[] = ['email', 'license-check', 'geocoding', 'drug-reference', 'pos-feed', 'directions'];

export class FaultInjector {
  private modes = new Map<AdapterName, FaultMode>();

  constructor(private readonly slowMs = 8000) {}

  get(adapter: AdapterName): FaultMode {
    return this.modes.get(adapter) ?? 'none';
  }

  set(adapter: AdapterName, mode: FaultMode): void {
    this.modes.set(adapter, mode);
  }

  reset(): void {
    this.modes.clear();
  }

  all(): Record<AdapterName, FaultMode> {
    return {
      email: this.get('email'),
      'license-check': this.get('license-check'),
      geocoding: this.get('geocoding'),
      'drug-reference': this.get('drug-reference'),
      'pos-feed': this.get('pos-feed'),
      directions: this.get('directions'),
    };
  }

  /** Throws when the adapter is in `unavailable` mode; waits when it is `slow`. */
  async apply(adapter: AdapterName): Promise<void> {
    const mode = this.get(adapter);
    if (mode === 'unavailable') throw new Error(`${adapter} is unavailable (fault injection)`);
    if (mode === 'slow') await new Promise((resolve) => setTimeout(resolve, this.slowMs));
  }
}
