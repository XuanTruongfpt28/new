import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middlewares/auth';
import { logServerActivity } from '../utils/activityLogger';
import { toJsonSafe } from '../utils/jsonSafe';
import { branchTargetSchema } from '../utils/validation';

interface BranchTargetRow {
  month_year: string;
  branch: string;
  target_vehicles: number;
}

export const getBranchTargets = async (req: AuthenticatedRequest, res: Response) => {
  const month = typeof req.query.month === 'string' ? req.query.month.trim() : '';
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return res.status(400).json({ success: false, message: 'Tham số tháng không hợp lệ (YYYY-MM)' });
  }

  try {
    const rows = await prisma.$queryRaw<BranchTargetRow[]>`
      SELECT "month_year", "branch", "target_vehicles"
      FROM "BranchTarget"
      WHERE "month_year" = ${month}
    `;

    return res.status(200).json({ success: true, data: toJsonSafe(rows) });
  } catch (error) {
    console.error('Error fetching branch targets:', error);
    return res.status(500).json({ success: false, message: 'Không thể tải chỉ tiêu doanh số' });
  }
};

export const upsertBranchTargets = async (req: AuthenticatedRequest, res: Response) => {
  const parsed = branchTargetSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu chỉ tiêu không hợp lệ',
    });
  }

  const { month_year, targets } = parsed.data;

  try {
    await prisma.$transaction(async (tx) => {
      for (const item of targets) {
        await tx.$executeRaw`
          INSERT INTO "BranchTarget" ("month_year", "branch", "target_vehicles", "updated_at")
          VALUES (${month_year}, ${item.branch}, ${item.target_vehicles}, NOW())
          ON CONFLICT ("month_year", "branch")
          DO UPDATE SET "target_vehicles" = ${item.target_vehicles}, "updated_at" = NOW()
        `;
      }
    });

    await logServerActivity({
      actionType: 'STATUS_CHANGE',
      description: `Cập nhật chỉ tiêu doanh số tháng [${month_year}]`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      message: `Đã cập nhật chỉ tiêu tháng ${month_year} thành công!`,
    });
  } catch (error) {
    console.error('Error saving branch targets:', error);
    return res.status(500).json({ success: false, message: 'Lỗi lưu chỉ tiêu doanh số' });
  }
};

export const getActivityLogs = async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT "id", "created_at", "username", "full_name", "branch", "action_type", "description"
      FROM "ActivityLog"
      ORDER BY "created_at" DESC
      LIMIT 150
    `;
    return res.status(200).json({ success: true, data: toJsonSafe(rows) });
  } catch (error) {
    console.error('Error fetching activity logs:', error);
    return res.status(500).json({ success: false, message: 'Không thể tải nhật ký thao tác' });
  }
};
