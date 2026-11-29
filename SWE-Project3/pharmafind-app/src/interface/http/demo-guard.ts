import { timingSafeEqual } from 'node:crypto';
import type { AppConfig } from '@/shared/config';
import { notFound, unauthenticated } from '@/shared/errors';

/**
 * Guards for operational entry points (plan T064, research R-11, R-13).
 * Demo routes exist only when DEMO_MODE=true (404 otherwise); cron routes need the bearer secret.
 */
export function assertDemoMode(config: AppConfig): void {
  if (!config.demoMode) throw notFound();
}

export function assertCronSecret(req: Request, config: AppConfig): void {
  const header = req.headers.get('authorization') ?? '';
  const expected = Buffer.from(`Bearer ${config.cronSecret}`);
  const actual = Buffer.from(header);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw unauthenticated('Missing or wrong cron secret.');
}
