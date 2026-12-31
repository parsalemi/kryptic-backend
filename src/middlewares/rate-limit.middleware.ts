import type { Request, Response, NextFunction } from 'express';
import { sendError } from '../utils/api-error.js';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  code?: string;
  message?: string;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export function rateLimit(options: RateLimitOptions) {
  const {
    windowMs,
    max,
    code = 'RATE_LIMITED',
    message = 'Too many requests. Please try again later.',
  } = options;
  const entries = new Map<string, RateLimitEntry>();
  const cleanupIntervalMs = Math.min(windowMs, 60 * 1000);
  let lastCleanup = Date.now();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (now - lastCleanup >= cleanupIntervalMs) {
      lastCleanup = now;
      for (const [key, entry] of entries) {
        if (entry.resetAt <= now) {
          entries.delete(key);
        }
      }
    }

    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = entries.get(key);
    if (!existing || existing.resetAt <= now) {
      entries.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    existing.count += 1;
    if (existing.count > max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      sendError(res, 429, code, message);
      return;
    }

    next();
  };
}
