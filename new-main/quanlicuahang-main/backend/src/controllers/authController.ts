import { Response } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../config/database';
import { AuthenticatedRequest, AuthUser, signAuthToken } from '../middlewares/auth';
import { safeCompareSecret } from '../middlewares/security';
import { logServerActivity } from '../utils/activityLogger';
import { changePasswordSchema, loginSchema } from '../utils/validation';

interface AccountRow {
  username: string;
  password: string;
  fullName?: string;
  fullname?: string;
  branch: string;
  role?: string;
}

const BCRYPT_HASH_PREFIX = /^\$2[aby]\$\d{2}\$/;
const BCRYPT_ROUNDS = 12;

const mapAccountUser = (row: AccountRow): AuthUser => ({
  username: row.username,
  fullName: row.fullName || row.fullname || row.username,
  branch: row.branch,
  role: row.role === 'admin' || row.username === 'admin' ? 'admin' : 'staff',
});

export const login = async (req: AuthenticatedRequest, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu đăng nhập không hợp lệ',
    });
  }

  const cleanUsername = parsed.data.username.trim().toLowerCase();
  const cleanPassword = parsed.data.password.trim();

  try {
    const rows = await prisma.$queryRaw<AccountRow[]>`
      SELECT * FROM "Account"
      WHERE LOWER("username") = ${cleanUsername}
      LIMIT 1
    `;

    const account = rows[0];
    if (!account || !account.password) {
      return res.status(401).json({
        success: false,
        message: 'Tên tài khoản hoặc mật khẩu không chính xác!',
      });
    }

    let passwordMatches = false;
    let needsHashUpgrade = false;

    if (BCRYPT_HASH_PREFIX.test(account.password)) {
      passwordMatches = await bcrypt.compare(cleanPassword, account.password);
    } else {
      // Legacy plaintext fallback: verify with constant-time compare and immediately upgrade to bcrypt
      passwordMatches = safeCompareSecret(cleanPassword, account.password);
      needsHashUpgrade = passwordMatches;
    }

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: 'Tên tài khoản hoặc mật khẩu không chính xác!',
      });
    }

    if (needsHashUpgrade) {
      const hashed = await bcrypt.hash(cleanPassword, BCRYPT_ROUNDS);
      await prisma.$executeRaw`
        UPDATE "Account" SET "password" = ${hashed}
        WHERE "username" = ${account.username}
      `;
    }

    const user = mapAccountUser(account);
    const token = signAuthToken(user);

    await logServerActivity({
      actionType: 'LOGIN',
      description: `Đăng nhập vào hệ thống (${user.fullName})`,
      user,
      req,
    });

    return res.status(200).json({
      success: true,
      token,
      user,
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi xác thực hệ thống',
    });
  }
};

export const getCurrentUser = async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Chưa đăng nhập' });
  }
  return res.status(200).json({
    success: true,
    user: req.user,
  });
};

export const logout = async (req: AuthenticatedRequest, res: Response) => {
  if (req.user) {
    await logServerActivity({
      actionType: 'LOGOUT',
      description: `Đăng xuất khỏi hệ thống (${req.user.fullName})`,
      user: req.user,
      req,
    });
  }
  return res.status(200).json({ success: true, message: 'Đã đăng xuất' });
};

export const listAccounts = async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await prisma.$queryRaw<AccountRow[]>`
      SELECT * FROM "Account"
      ORDER BY "username" ASC
    `;

    // Explicitly strip passwords from API response
    const accounts = rows.map(mapAccountUser);
    return res.status(200).json({
      success: true,
      data: accounts,
    });
  } catch (error) {
    console.error('List accounts error:', error);
    return res.status(500).json({
      success: false,
      message: 'Không thể tải danh sách tài khoản',
    });
  }
};

export const changeAccountPassword = async (req: AuthenticatedRequest, res: Response) => {
  const rawUsername = Array.isArray(req.params.username) ? req.params.username[0] : req.params.username;
  const targetUsername = (rawUsername || '').trim();
  if (!targetUsername || targetUsername.length > 64) {
    return res.status(400).json({ success: false, message: 'Tên tài khoản không hợp lệ' });
  }

  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Mật khẩu mới không hợp lệ',
    });
  }

  try {
    const existing = await prisma.$queryRaw<{ username: string }[]>`
      SELECT "username" FROM "Account"
      WHERE "username" = ${targetUsername}
      LIMIT 1
    `;
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    }

    const hashedPassword = await bcrypt.hash(parsed.data.newPassword, BCRYPT_ROUNDS);
    await prisma.$executeRaw`
      UPDATE "Account" SET "password" = ${hashedPassword}
      WHERE "username" = ${targetUsername}
    `;

    await logServerActivity({
      actionType: 'STATUS_CHANGE',
      description: `Đổi mật khẩu tài khoản [${targetUsername}] trên toàn hệ thống`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      message: `Đã đổi mật khẩu cho tài khoản [${targetUsername}] thành công!`,
    });
  } catch (error) {
    console.error('Change password error:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi cập nhật mật khẩu',
    });
  }
};
