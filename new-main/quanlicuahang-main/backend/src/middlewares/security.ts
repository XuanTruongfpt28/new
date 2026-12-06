import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';

const DEFAULT_DEV_ORIGINS = ['http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173'];
const DEFAULT_PROD_ORIGINS = ['https://xedienthanhtuoigiaodien.vercel.app'];
const PROJECT_PREVIEW_ORIGIN_REGEX = /^https:\/\/xedienthanhtuoigiaodien-[a-z0-9-]+-xedienthanhtuoi\.vercel\.app$/i;

const normalizeOrigin = (origin: string): string => origin.trim().replace(/\/+$/, '');

/**
 * Sets baseline HTTP security headers without requiring external packages.
 */
export const securityHeaders = (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
};

/**
 * Returns the configured CORS origin allowlist.
 * Rejects unknown browser origins instead of allowing wildcard '*'.
 */
export const getAllowedOrigins = (): string[] => {
  const configured = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);

  if (process.env.NODE_ENV !== 'production') {
    return Array.from(new Set([...configured, ...DEFAULT_DEV_ORIGINS]));
  }
  return configured.length > 0 ? configured : DEFAULT_PROD_ORIGINS;
};

export const corsOriginValidator = (
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void
) => {
  // Allow non-browser / server-to-server requests (e.g. Google Apps Script webhook, curl)
  if (!origin) {
    return callback(null, true);
  }

  const normalized = normalizeOrigin(origin);
  const allowedOrigins = getAllowedOrigins();
  if (allowedOrigins.includes(normalized) || PROJECT_PREVIEW_ORIGIN_REGEX.test(normalized)) {
    return callback(null, true);
  }

  return callback(new Error('Origin not allowed by CORS'));
};

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

/**
 * Lightweight in-memory fixed-window rate limiter.
 */
export const createRateLimiter = (options: { windowMs: number; max: number; message: string }) => {
  const buckets = new Map<string, RateLimitBucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    // Periodically prune expired entries to prevent unbounded memory growth
    if (buckets.size > 2000) {
      for (const [key, entry] of buckets.entries()) {
        if (entry.resetAt <= now) {
          buckets.delete(key);
        }
      }
    }

    const clientIp = getClientIp(req);
    const key = `${clientIp}:${req.baseUrl || req.path}`;
    const current = buckets.get(key);

    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }

    if (current.count >= options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        message: options.message,
      });
    }

    current.count += 1;
    return next();
  };
};

export const getClientIp = (req: Request): string => {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
};

/**
 * Constant-time string comparison to avoid timing side channels on secrets.
 */
export const safeCompareSecret = (provided: string, expected: string): boolean => {
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
};
