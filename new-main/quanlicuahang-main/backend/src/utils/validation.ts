import { z } from 'zod';
import { SALES_STAFF } from '../config/salesStaff';

const MAX_PG_INT = 2147483647;

export const parsePositiveIntId = (raw: string | string[] | undefined): number | null => {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (!val || !/^\d+$/.test(val)) return null;
  const parsed = Number(val);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > MAX_PG_INT) return null;
  return parsed;
};

export const safePriceValue = (raw: unknown): number | null => {
  if (raw === undefined || raw === null || raw === '') return null;
  const digits = String(raw).replace(/[^0-9]/g, '');
  if (!digits) return null;
  const parsed = parseInt(digits, 10);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_PG_INT) return null;
  return parsed;
};

const sanitizeOptionalHttpUrl = (val: unknown): string | null => {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed === '---') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.slice(0, 1000);
    }
  } catch {
    return null;
  }
  return null;
};

const optionalSafeUrl = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => sanitizeOptionalHttpUrl(val));

const optionalTrimmedString = (max: number) =>
  z
    .union([z.string().trim().max(max), z.number().transform((n) => String(n)), z.null()])
    .optional()
    .transform((v) => {
      if (v === null || v === undefined) return null;
      const trimmed = String(v).trim();
      return trimmed ? trimmed : null;
    });

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Vui lòng nhập tên tài khoản').max(64),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(128),
});

export const changePasswordSchema = z.object({
  newPassword: z
    .string()
    .trim()
    .min(8, 'Mật khẩu mới phải có tối thiểu 8 ký tự')
    .max(128, 'Mật khẩu tối đa 128 ký tự'),
});

export const customerBodySchema = z.object({
  fullName: z.string().trim().min(1, 'Tên khách hàng là bắt buộc').max(200),
  phone: optionalTrimmedString(30),
  address: optionalTrimmedString(500),
  brand: optionalTrimmedString(100),
  model: optionalTrimmedString(150),
  vehicleName: optionalTrimmedString(250),
  color: optionalTrimmedString(100),
  price: z.union([z.number(), z.string(), z.null(), z.undefined()]).optional(),
  staffName: optionalTrimmedString(120),
  branchName: optionalTrimmedString(120),
  frameNumber: optionalTrimmedString(100),
  batteryNumber: optionalTrimmedString(100),
  imageUrl: optionalSafeUrl,
  formTimestamp: optionalTrimmedString(100),
  quantity: z.union([z.number(), z.string(), z.null()]).optional(),
  sparePartId: z.union([z.number(), z.string(), z.null()]).optional(),
});

export const webhookCustomerSchema = z.object({
  timestamp: optionalTrimmedString(100),
  fullName: z.string().trim().min(1, 'FullName is required').max(200),
  phone: optionalTrimmedString(30),
  address: optionalTrimmedString(500),
  brand: optionalTrimmedString(100),
  model: optionalTrimmedString(150),
  vehicleName: optionalTrimmedString(250),
  price: z.union([z.number(), z.string(), z.null(), z.undefined()]).optional(),
  giaBan: z.union([z.number(), z.string(), z.null(), z.undefined()]).optional(),
  salePrice: z.union([z.number(), z.string(), z.null(), z.undefined()]).optional(),
  staffName: optionalTrimmedString(120),
  branchName: optionalTrimmedString(120),
  imageUrl: optionalSafeUrl,
  color: optionalTrimmedString(100),
  frameNumber: optionalTrimmedString(100),
  batteryNumber: optionalTrimmedString(100),
  quantity: z.union([z.number(), z.string(), z.null()]).optional(),
});

export const inventoryCreateSchema = z.object({
  branch: z.string().trim().min(1).max(120),
  brand: z.string().trim().min(1).max(100),
  model: z.string().trim().min(1).max(150),
  color: z.string().trim().min(1).max(100),
  frame_number: z.string().trim().min(1).max(100),
  battery_number: optionalTrimmedString(100),
  note: optionalTrimmedString(300),
});

export const inventoryBatchImportSchema = z.object({
  items: z.array(inventoryCreateSchema).min(1).max(1000),
});

export const inventoryTransferSchema = z.object({
  frame_number: z.string().trim().min(1).max(100),
  toBranch: z.string().trim().min(1).max(120),
  note: optionalTrimmedString(300),
});

export const inventoryBatchTransferSchema = z.object({
  ids: z.array(z.number().int().positive().max(MAX_PG_INT)).min(1).max(1000),
  toBranch: z.string().trim().min(1).max(120),
  note: optionalTrimmedString(300),
});

export const inventoryBatchDeleteSchema = z.object({
  ids: z.array(z.number().int().positive().max(MAX_PG_INT)).min(1).max(1000),
});

export const branchTargetSchema = z.object({
  month_year: z.string().regex(/^\d{4}-\d{2}$/, 'Tháng không hợp lệ (YYYY-MM)'),
  targets: z
    .array(
      z.object({
        branch: z.string().trim().min(1).max(120),
        target_vehicles: z.number().int().min(0).max(99999),
      })
    )
    .min(1)
    .max(50),
});

export const sparePartCreateSchema = z.object({
  code: optionalTrimmedString(60),
  name: z.string().trim().min(1, 'Tên phụ tùng là bắt buộc').max(200),
  category: z.string().trim().min(1).max(100).default('Khác'),
  unit: z.string().trim().min(1).max(40).default('Cái'),
  branch: z.string().trim().min(1).max(120).default('Chợ Mới'),
  retail_price: z.number().int().min(0).max(MAX_PG_INT),
  wholesale_price: z.number().int().min(0).max(MAX_PG_INT),
  cost_price: z.number().int().min(0).max(MAX_PG_INT).optional().default(0),
  stock_qty: z.number().int().min(0).max(1000000).optional().default(0),
  min_stock: z.number().int().min(0).max(100000).optional().default(5),
  note: optionalTrimmedString(500),
});

export const sparePartUpdateSchema = sparePartCreateSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Không có dữ liệu cập nhật' }
);

export const sparePartImportSchema = z.object({
  quantity: z.number().int().min(1, 'Số lượng nhập phải >= 1').max(100000),
  unit_price: z.number().int().min(0).max(MAX_PG_INT).optional(),
  note: optionalTrimmedString(500),
});

export const sparePartSellSchema = z.object({
  sale_type: z.enum(['sale_retail', 'sale_wholesale']),
  quantity: z.number().int().min(1, 'Số lượng xuất bán phải >= 1').max(100000),
  unit_price: z.number().int().min(0).max(MAX_PG_INT).optional(),
  seller_name: z
    .string({ message: 'Vui lòng chọn nhân viên bán hàng' })
    .trim()
    .refine((name) => SALES_STAFF.includes(name), 'Vui lòng chọn nhân viên bán hàng trong danh sách'),
  customer_name: optionalTrimmedString(150),
  customer_phone: optionalTrimmedString(30),
  note: optionalTrimmedString(500),
});

export const sparePartTransferSchema = z.object({
  to_branch: z.string().trim().min(1, 'Vui lòng chọn chi nhánh nhận').max(120),
  quantity: z.number().int().min(1, 'Số lượng chuyển phải >= 1').max(100000),
  note: optionalTrimmedString(500),
});

export const sparePartSyncOrdersSchema = z.object({
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ (YYYY-MM-DD)').optional(),
});

export const sparePartBatchImportSchema = z.object({
  branch: optionalTrimmedString(120),
  mode: z.enum(['upsert_overwrite', 'upsert_add', 'create_only']).optional().default('upsert_overwrite'),
  items: z
    .array(
      z.object({
        code: optionalTrimmedString(60),
        name: z.string().trim().min(1, 'Tên phụ tùng là bắt buộc').max(200),
        category: z.string().trim().min(1).max(100).default('Khác'),
        unit: z.string().trim().min(1).max(40).default('Cái'),
        branch: optionalTrimmedString(120),
        retail_price: z.number().int().min(0).max(MAX_PG_INT).optional().default(0),
        wholesale_price: z.number().int().min(0).max(MAX_PG_INT).optional().default(0),
        cost_price: z.number().int().min(0).max(MAX_PG_INT).optional().default(0),
        stock_qty: z.number().int().min(0).max(1000000).optional().default(0),
        min_stock: z.number().int().min(0).max(100000).optional().default(5),
        note: optionalTrimmedString(500),
      })
    )
    .min(1, 'Danh sách nhập không được trống')
    .max(1000, 'Tối đa 1000 mặt hàng mỗi lần nhập'),
});
