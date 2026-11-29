import type { Logger } from './logger';
import { type AdapterResult, unavailable } from './result';

/**
 * Bounded-time adapter call (plan T017, constitution Principle IV). A timeout or a thrown error becomes
 * `{kind:'unavailable'}`; only adapter name, operation, failure type and duration are logged.
 */
export async function callAdapter<T>(
  name: string,
  operation: string,
  fn: () => Promise<AdapterResult<T>>,
  timeoutMs: number,
  logger?: Logger,
): Promise<AdapterResult<T>> {
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<AdapterResult<T>>((resolve) => {
    timer = setTimeout(() => resolve(unavailable('timeout')), timeoutMs);
  });
  try {
    const result = await Promise.race([fn().catch(() => unavailable('failure') as AdapterResult<T>), timeout]);
    if (result.kind === 'unavailable') {
      logger?.warn('adapter_unavailable', { adapter: name, operation, failure: result.reason, durationMs: Date.now() - started });
    }
    return result;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
