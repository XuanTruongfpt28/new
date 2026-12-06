import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getClientIp, safeCompareSecret } from './security';

export interface AuthUser {
  username: string;
  fullName: string;
  branch: string;
  role: 'admin' | 'staff';
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

const WEAK_PLACEHOLDER_SECRETS = new Set([
  'super_secret_key_local_change_me_123',
  'super_refresh_secret_key_local_456',
  'local_webhook_secret_key_789',
  'changeme',
  'secret',
]);

export const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET?.trim() || '';
  if (!secret || secret.length < 16 || (process.env.NODE_ENV === 'production' && WEAK_PLACEHOLDER_SECRETS.has(secret))) {
    throw new Error('JWT_SECRET is missing or insecure');
  }
  return secret;
};

export const signAuthToken = (user: AuthUser): string => {
  return jwt.sign(
    {
      username: user.username,
      fullName: user.fullName,
      branch: user.branch,
      role: user.role,
    },
    getJwtSecret(),
    { expiresIn: '12h', algorithm: 'HS256' }
  );
};

/**
 * Verifies Bearer JWT token on protected routes.
 */
export const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập để tiếp tục' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ success: false, message: 'Token xác thực không hợp lệ' });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] }) as AuthUser;
    if (!decoded?.username || !decoded?.role) {
      return res.status(401).json({ success: false, message: 'Token xác thực không hợp lệ' });
    }
    req.user = {
      username: decoded.username,
      fullName: decoded.fullName,
      branch: decoded.branch,
      role: decoded.role === 'admin' ? 'admin' : 'staff',
    };
    return next();
  } catch {
    return res.status(401).json({ success: false, message: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ' });
  }
};

/**
 * Restricts route access to admin accounts only.
 */
export const requireAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập để tiếp tục' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Bạn không có quyền quản trị để thực hiện thao tác này' });
  }
  return next();
};

const webhookFailBuckets = new Map<string, { count: number; resetAt: number }>();

/**
 * Validates shared webhook secret on Google Apps Script / Form webhook endpoints.
 * Rate-limits repeated invalid secret attempts while allowing legitimate batch syncs.
 */
export const verifyWebhookSecret = (req: Request, res: Response, next: NextFunction) => {
  const expectedSecret = process.env.WEBHOOK_SECRET?.trim() || '';
  if (!expectedSecret || expectedSecret.length < 16 || (process.env.NODE_ENV === 'production' && WEAK_PLACEHOLDER_SECRETS.has(expectedSecret))) {
    return res.status(503).json({ success: false, message: 'Webhook chưa được cấu hình bảo mật' });
  }

  const now = Date.now();
  const clientIp = getClientIp(req);
  const failBucket = webhookFailBuckets.get(clientIp);
  if (failBucket && failBucket.resetAt > now && failBucket.count >= 20) {
    return res.status(429).json({ success: false, message: 'Quá nhiều lần xác thực webhook thất bại' });
  }

  const headerSecret = typeof req.headers['x-webhook-secret'] === 'string' ? req.headers['x-webhook-secret'].trim() : '';
  const bearerHeader = typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
    ? req.headers.authorization.slice('Bearer '.length).trim()
    : '';
  const provided = headerSecret || bearerHeader;

  if (!provided || !safeCompareSecret(provided, expectedSecret)) {
    if (!failBucket || failBucket.resetAt <= now) {
      webhookFailBuckets.set(clientIp, { count: 1, resetAt: now + 15 * 60 * 1000 });
    } else {
      failBucket.count += 1;
    }
    return res.status(401).json({ success: false, message: 'Webhook secret không hợp lệ' });
  }

  webhookFailBuckets.delete(clientIp);
  return next();
};
