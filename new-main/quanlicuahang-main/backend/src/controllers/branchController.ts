import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';

const branchCreateSchema = z.object({
  name: z.string().trim().min(1, 'Tên chi nhánh là bắt buộc').max(120),
  address: z.string().trim().max(300).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
});

const branchUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  address: z.string().trim().max(300).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  isActive: z.boolean().optional(),
});

const uuidSchema = z.string().uuid();

// 1. Tạo Chi Nhánh Mới (Create)
export const createBranch = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = branchCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu chi nhánh không hợp lệ',
      });
    }

    const branch = await prisma.branch.create({
      data: parsed.data,
    });

    res.status(201).json({ success: true, data: branch });
  } catch (error) {
    next(error);
  }
};

// 2. Lấy Danh Sách Chi Nhánh (Read All)
export const getAllBranches = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const branches = await prisma.branch.findMany({
      orderBy: { createdAt: 'desc' },
    });

    res.status(200).json({ success: true, count: branches.length, data: branches });
  } catch (error) {
    next(error);
  }
};

// 3. Lấy Chi Tiết 1 Chi Nhánh (Read One)
export const getBranchById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!uuidSchema.safeParse(id).success) {
      return res.status(400).json({ success: false, message: 'ID chi nhánh không hợp lệ' });
    }

    const branch = await prisma.branch.findUnique({
      where: { id },
    });

    if (!branch) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy chi nhánh' });
    }

    res.status(200).json({ success: true, data: branch });
  } catch (error) {
    next(error);
  }
};

// 4. Cập Nhật Chi Nhánh (Update)
export const updateBranch = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!uuidSchema.safeParse(id).success) {
      return res.status(400).json({ success: false, message: 'ID chi nhánh không hợp lệ' });
    }

    const parsed = branchUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật không hợp lệ',
      });
    }

    const updatedBranch = await prisma.branch.update({
      where: { id },
      data: parsed.data,
    });

    res.status(200).json({ success: true, data: updatedBranch });
  } catch (error) {
    next(error);
  }
};

// 5. Xóa Chi Nhánh (Delete)
export const deleteBranch = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!uuidSchema.safeParse(id).success) {
      return res.status(400).json({ success: false, message: 'ID chi nhánh không hợp lệ' });
    }

    await prisma.branch.delete({
      where: { id },
    });

    res.status(200).json({ success: true, message: 'Xóa chi nhánh thành công' });
  } catch (error) {
    next(error);
  }
};
