/**
 * Typed adapter results (contracts/adapter-ports.md). `unavailable` (the system could not answer)
 * is never to be shown to a user as an error in their input (constitution Principle IV).
 */
export type AdapterResult<T> =
  | { kind: 'ok'; value: T }
  | { kind: 'no_match' }
  | { kind: 'unavailable'; reason: 'timeout' | 'failure' };

export const ok = <T>(value: T): AdapterResult<T> => ({ kind: 'ok', value });
export const noMatch = (): AdapterResult<never> => ({ kind: 'no_match' });
export const unavailable = (reason: 'timeout' | 'failure' = 'failure'): AdapterResult<never> => ({ kind: 'unavailable', reason });
