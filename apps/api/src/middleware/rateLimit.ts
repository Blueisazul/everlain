import type { MiddlewareHandler } from 'hono';

interface RateBucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix?: string;
  trustProxy?: boolean;
  maxBuckets?: number;
}

export function createRateLimitMiddleware(options: RateLimitOptions): MiddlewareHandler {
  const buckets = new Map<string, RateBucket>();
  const trustProxy = options.trustProxy ?? process.env.TRUST_PROXY === 'true';
  const maxBuckets = options.maxBuckets ?? 10_000;

  const pruneExpired = (now: number) => {
    for (const [k, v] of buckets.entries()) {
      if (now >= v.resetAt) {
        buckets.delete(k);
      }
    }
  };

  return async (c, next) => {
    const ip = trustProxy
      ? c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
        c.req.header('x-real-ip') ||
        'local'
      : 'local';
    const key = `${options.keyPrefix ?? 'global'}:${ip}`;
    const now = Date.now();

    if (buckets.size >= maxBuckets) {
      pruneExpired(now);
      if (buckets.size >= maxBuckets) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) buckets.delete(oldestKey);
      }
    }

    const existing = buckets.get(key);
    if (!existing || now >= existing.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      await next();
      return;
    }

    existing.count += 1;
    if (existing.count > options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      c.header('Retry-After', String(retryAfterSec));
      return c.json(
        { error: 'Demasiadas solicitudes. Intenta de nuevo más tarde.' },
        429
      );
    }

    await next();
  };
}
