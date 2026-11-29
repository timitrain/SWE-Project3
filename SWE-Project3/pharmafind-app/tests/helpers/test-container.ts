import { buildContainer, type Container } from '@/composition/container';
import type { AppConfig } from '@/shared/config';
import { createMemoryLogger } from '@/shared/logger';

/**
 * Fresh container for tests (plan T047): fixed clock, cheap password hashing, small limits, mock adapters
 * only (never real systems), and an in-memory logger so redaction can be checked.
 */
export const T0 = new Date('2026-11-29T12:00:00Z');

export async function createTestContainer(over: { config?: Partial<AppConfig>; seed?: boolean } = {}): Promise<Container & { logLines: string[] }> {
  const { logger, lines } = createMemoryLogger();
  const c = await buildContainer({
    config: { adapterTimeoutMs: 400, rateLimit: { windowSeconds: 600, signup: 50, codeRequest: 50, codeGuess: 100, login: 100 }, ...(over.config ?? {}) },
    seed: over.seed,
    hasherCost: { N: 2 ** 10, r: 8, p: 1 },
    clockAt: T0,
    logger,
  });
  return Object.assign(c, { logLines: lines });
}

/** Makes route handlers use this container (they call getContainer(), which reads this global). */
export function installContainer(c: Container): void {
  (globalThis as unknown as Record<string, unknown>)['__pharmafind_container__'] = Promise.resolve(c);
}

/** The newest 6-digit code emailed to an address (mock mailbox), or null. */
export function latestCode(c: Container, email: string): string | null {
  for (const m of c.email.mailbox()) {
    if (m.to.toLowerCase() === email.toLowerCase() && m.kind === 'security_code') {
      const match = /\b(\d{6})\b/.exec(m.body);
      if (match) return match[1] ?? null;
    }
  }
  return null;
}
