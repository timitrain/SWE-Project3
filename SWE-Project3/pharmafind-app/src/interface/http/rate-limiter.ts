import type { Clock } from '@/shared/clock';
import { rateLimited } from '@/shared/errors';

/** In-memory sliding-window rate limiter (plan T036, research R-04); keyed by email and IP. */
export interface RateLimiter {
  /** Records a hit and throws a rate-limited error when the limit within the window is exceeded. */
  hit(key: string, limit: number, windowSeconds: number): void;
  reset(): void;
}

export class SlidingWindowRateLimiter implements RateLimiter {
  private hits = new Map<string, number[]>();

  constructor(private readonly clock: Clock) {}

  hit(key: string, limit: number, windowSeconds: number): void {
    const now = this.clock.now().getTime();
    const windowStart = now - windowSeconds * 1000;
    const recent = (this.hits.get(key) ?? []).filter((t) => t > windowStart);
    if (recent.length >= limit) {
      const oldest = recent[0] ?? now;
      const retryAfter = Math.max(1, Math.ceil((oldest + windowSeconds * 1000 - now) / 1000));
      this.hits.set(key, recent);
      throw rateLimited(retryAfter);
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 5000) {
      for (const [k, v] of this.hits) if (v.every((t) => t <= windowStart)) this.hits.delete(k);
    }
  }

  reset(): void {
    this.hits.clear();
  }
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0]?.trim() || 'unknown';
  return req.headers.get('x-real-ip') ?? 'local';
}
