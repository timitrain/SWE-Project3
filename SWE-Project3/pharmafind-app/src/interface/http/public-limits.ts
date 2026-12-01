import type { AppConfig } from '@/shared/config';
import { clientIp, type RateLimiter } from './rate-limiter';

/**
 * Rate limit for the public consumer routes (FR-030, research R-09), by the caller's address and the route
 * group. The key holds only the address and the group: never a location or a search word. Limits come from
 * `config.publicRateLimit`, so normal use is unaffected and tests can use small values.
 */
export type PublicGroup = 'search' | 'other' | 'directions';

export function limitPublic(req: Request, c: { limiter: RateLimiter; config: Pick<AppConfig, 'publicRateLimit'> }, group: PublicGroup): void {
  const cfg = c.config.publicRateLimit;
  c.limiter.hit(`public:${group}:${clientIp(req)}`, cfg[group], cfg.windowSeconds);
}
