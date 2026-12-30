import type { NextFunction, Request, Response } from 'express';
import { ERROR_CODES } from '@evalmesh/shared';
import { AppError } from './context.js';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyFn?: (req: Request) => string;
  message?: string;
  forceEnableInTest?: boolean;
}

/**
 * In-memory sliding-window rate limiter suitable for single-node deployments.
 * Disabled automatically when NODE_ENV === 'test' unless forceEnableInTest is true.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, number[]>();
  const message = options.message ?? '请求过于频繁，请稍后重试';
  const keyFn = options.keyFn ?? ((req: Request) => req.ip || req.socket.remoteAddress || 'unknown');

  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, fresh);
      }
    }
  }, 60_000);
  cleanupTimer.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    if (process.env.NODE_ENV === 'test' && !options.forceEnableInTest) {
      next();
      return;
    }

    const now = Date.now();
    const cutoff = now - options.windowMs;
    const key = keyFn(req);
    const existing = (buckets.get(key) ?? []).filter((t) => t > cutoff);

    if (existing.length >= options.max) {
      const oldest = existing[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(options.max));
      res.setHeader('X-RateLimit-Remaining', '0');
      next(new AppError(429, ERROR_CODES.RATE_LIMITED, message));
      return;
    }

    existing.push(now);
    buckets.set(key, existing);
    res.setHeader('X-RateLimit-Limit', String(options.max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.max - existing.length)));
    next();
  };
}
