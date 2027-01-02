import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middlewares/auth';
import { logServerActivity } from '../utils/activityLogger';
import { isBatteryOnlyOrder } from '../utils/inventorySync';
import { toJsonSafe } from '../utils/jsonSafe';
import {
  ensureSparePartTables,
  normalizeBranchName,
  SparePartRow,
  tryDeductSparePartByCustomerOrder,
} from '../utils/sparePartSync';
import {
  parsePositiveIntId,
  sparePartBatchImportSchema,
  sparePartCreateSchema,
  sparePartImportSchema,
  sparePartSellSchema,
  sparePartSyncOrdersSchema,
  sparePartTransferSchema,
  sparePartUpdateSchema,
} from '../utils/validation';

interface SparePartLogRow {
  id: number | bigint;
  part_id: number | bigint | null;
  part_code: string | null;
  part_name: string;
  category: string | null;
  unit: string | null;
  branch: string;
  to_branch?: string | null;
  type: string;
  quantity: number;
  unit_price: number;
  total_amount: number | bigint;
  customer_id?: number | null;
  customer_name: string | null;
  customer_phone: string | null;
  note: string | null;
  created_by: string | null;
  created_at: Date | string;
}

export const getSparePartsOverview = async (req: AuthenticatedRequest, res: Response) => {
  try {
    await ensureSparePartTables();
    const includeLogs = req.query.includeLogs !== '0';

    const itemsPromise = prisma.$queryRaw<SparePartRow[]>`
      SELECT "id", "code", "name", "category", "unit", "branch", "retail_price", "wholesale_price", "cost_price", "stock_qty", "min_stock", "note", "created_at", "updated_at"
      FROM "SparePart"
      ORDER BY "id" DESC
    `;

    const logsPromise = includeLogs
      ? prisma.$queryRaw<SparePartLogRow[]>`
          SELECT "id", "part_id", "part_code", "part_name", "category", "unit", "branch", "to_branch", "type", "quantity", "unit_price", "total_amount", "customer_id", "customer_name", "customer_phone", "note", "created_by", "created_at"
          FROM "SparePartLog"
          ORDER BY "created_at" DESC
          LIMIT 500
        `
      : Promise.resolve(null);

    // Queried separately so imports/transfers never push older sales out of the history
    const saleLogsPromise = includeLogs
      ? prisma.$queryRaw<SparePartLogRow[]>`
          SELECT "id", "part_id", "part_code", "part_name", "category", "unit", "branch", "to_branch", "type", "quantity", "unit_price", "total_amount", "customer_id", "customer_name", "customer_phone", "note", "created_by", "created_at"
          FROM "SparePartLog"
          WHERE "type" IN ('sale_retail', 'sale_wholesale')
          ORDER BY "created_at" DESC
          LIMIT 5000
        `
      : Promise.resolve(null);

    const customerStaffPromise = prisma.$queryRaw<{ staffName: string | null }[]>`
      SELECT DISTINCT "staffName"
      FROM "Customer"
      WHERE "staffName" IS NOT NULL AND TRIM("staffName") <> ''
      LIMIT 200
    `;

    const logStaffPromise = prisma.$queryRaw<{ created_by: string | null }[]>`
      SELECT DISTINCT "created_by"
      FROM "SparePartLog"
      WHERE "type" IN ('sale_retail', 'sale_wholesale')
        AND "created_by" IS NOT NULL
        AND TRIM("created_by") <> ''
      LIMIT 200
    `;

    const [items, logs, saleLogs, customerStaffRows, logStaffRows] = await Promise.all([
      itemsPromise,
      logsPromise,
      saleLogsPromise,
      customerStaffPromise,
      logStaffPromise,
    ]);
    const lowStockCount = items.filter((item) => Number(item.stock_qty) <= Number(item.min_stock)).length;

    const ignoredNames = new Set([
      'admin',
      'ban quản trị (admin)',
      'nhân viên',
      'google form',
      'quản trị',
      'kế toán',
    ]);
    const staffSet = new Set<string>();
    const addStaffNames = (raw?: string | null) => {
      if (!raw) return;
      for (const part of raw.split(',')) {
        const cleaned = part.trim();
        const lower = cleaned.toLowerCase();
        if (
          cleaned &&
          !ignoredNames.has(lower) &&
          !lower.startsWith('chi nhánh ') &&
          !lower.startsWith('cn')
        ) {
          staffSet.add(cleaned);
        }
      }
    };
    customerStaffRows.forEach((r) => addStaffNames(r.staffName));
    logStaffRows.forEach((r) => addStaffNames(r.created_by));
    const staffNames = Array.from(staffSet).sort((a, b) => a.localeCompare(b, 'vi'));

    return res.status(200).json({
      success: true,
      data: {
        items: toJsonSafe(items),
        lowStockCount,
        staffNames,
        logs: logs ? toJsonSafe(logs) : undefined,
        saleLogs: saleLogs ? toJsonSafe(saleLogs) : undefined,
      },
    });
  } catch (error) {
    console.error('Error loading spare parts:', error);
    return res.status(500).json({ success: false, message: 'Không thể tải danh sách phụ tùng!' });
  }
};

export const createSparePart = async (req: AuthenticatedRequest, res: Response) => {
  const parsed = sparePartCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu phụ tùng không hợp lệ',
    });
  }

  const data = parsed.data;
  const canonicalBranch = normalizeBranchName(data.branch);
  const actorName = req.user?.fullName || 'Quản trị';

  try {
    await ensureSparePartTables();

    const created = await prisma.$transaction(async (tx) => {
      const insertedRows = await tx.$queryRaw<SparePartRow[]>`
        INSERT INTO "SparePart" ("code", "name", "category", "unit", "branch", "retail_price", "wholesale_price", "cost_price", "stock_qty", "min_stock", "note")
        VALUES (
          ${data.code},
          ${data.name},
          ${data.category},
          ${data.unit},
          ${canonicalBranch},
          ${data.retail_price},
          ${data.wholesale_price},
          ${data.cost_price},
          ${data.stock_qty},
          ${data.min_stock},
          ${data.note}
        )
        RETURNING *
      `;
      const part = insertedRows[0];

      if (data.stock_qty > 0) {
        const importUnitPrice = data.cost_price || 0;
        const totalAmount = BigInt(data.stock_qty) * BigInt(importUnitPrice);
        await tx.$executeRaw`
          INSERT INTO "SparePartLog" ("part_id", "part_code", "part_name", "category", "unit", "branch", "type", "quantity", "unit_price", "total_amount", "note", "created_by")
          VALUES (
            ${part.id},
            ${part.code},
            ${part.name},
            ${part.category},
            ${part.unit},
            ${part.branch},
            'import',
            ${data.stock_qty},
            ${importUnitPrice},
            ${totalAmount},
            ${data.note || 'Nhập kho ban đầu khi tạo phụ tùng'},
            ${actorName}
          )
        `;
      }

      return part;
    });

    await logServerActivity({
      actionType: 'IMPORT',
      description: `Thêm phụ tùng mới: [${data.name}] (${canonicalBranch}) - SL: ${data.stock_qty} - Giá lẻ: ${data.retail_price.toLocaleString('vi-VN')}đ`,
      user: req.user,
      req,
    });

    return res.status(201).json({
      success: true,
      data: toJsonSafe(created),
      message: `Đã thêm phụ tùng [${data.name}] thành công!`,
    });
  } catch (error) {
    console.error('Error creating spare part:', error);
    return res.status(500).json({ success: false, message: 'Không thể thêm phụ tùng!' });
  }
};

export const updateSparePart = async (req: AuthenticatedRequest, res: Response) => {
  const id = parsePositiveIntId(req.params.id);
  if (!id) {
    return res.status(400).json({ success: false, message: 'ID phụ tùng không hợp lệ' });
  }

  const parsed = sparePartUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật không hợp lệ',
    });
  }

  const patch = parsed.data;
  const actorName = req.user?.fullName || 'Quản trị';

  try {
    await ensureSparePartTables();

    const rows = await prisma.$queryRaw<SparePartRow[]>`
      SELECT * FROM "SparePart" WHERE "id" = ${id} LIMIT 1
    `;
    const existing = rows[0];
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy phụ tùng' });
    }

    const nextCode = patch.code !== undefined ? patch.code : existing.code;
    const nextName = patch.name ?? existing.name;
    const nextCategory = patch.category ?? existing.category;
    const nextUnit = patch.unit ?? existing.unit;
    const nextBranch = patch.branch ? normalizeBranchName(patch.branch) : existing.branch;
    const nextRetail = patch.retail_price ?? Number(existing.retail_price);
    const nextWholesale = patch.wholesale_price ?? Number(existing.wholesale_price);
    const nextCost = patch.cost_price ?? Number(existing.cost_price);
    const nextStock = patch.stock_qty ?? Number(existing.stock_qty);
    const nextMinStock = patch.min_stock ?? Number(existing.min_stock);
    const nextNote = patch.note !== undefined ? patch.note : existing.note;

    const stockDiff = nextStock - Number(existing.stock_qty);

    const updated = await prisma.$transaction(async (tx) => {
      const updatedRows = await tx.$queryRaw<SparePartRow[]>`
        UPDATE "SparePart"
        SET "code" = ${nextCode},
            "name" = ${nextName},
            "category" = ${nextCategory},
            "unit" = ${nextUnit},
            "branch" = ${nextBranch},
            "retail_price" = ${nextRetail},
            "wholesale_price" = ${nextWholesale},
            "cost_price" = ${nextCost},
            "stock_qty" = ${nextStock},
            "min_stock" = ${nextMinStock},
            "note" = ${nextNote},
            "updated_at" = NOW()
        WHERE "id" = ${id}
        RETURNING *
      `;

      if (stockDiff !== 0) {
        await tx.$executeRaw`
          INSERT INTO "SparePartLog" ("part_id", "part_code", "part_name", "category", "unit", "branch", "type", "quantity", "unit_price", "total_amount", "note", "created_by")
          VALUES (
            ${existing.id},
            ${nextCode},
            ${nextName},
            ${nextCategory},
            ${nextUnit},
            ${nextBranch},
            'adjust',
            ${Math.abs(stockDiff)},
            ${nextCost},
            0,
            ${`Điều chỉnh tồn kho thủ công (${stockDiff > 0 ? '+' : ''}${stockDiff} ${nextUnit})`},
            ${actorName}
          )
        `;
      }

      return updatedRows[0];
    });

    await logServerActivity({
      actionType: 'STATUS_CHANGE',
      description: `Cập nhật phụ tùng: [${nextName}] (${nextBranch}) - Giá lẻ: ${nextRetail.toLocaleString('vi-VN')}đ, Đại lý: ${nextWholesale.toLocaleString('vi-VN')}đ, Tồn: ${nextStock}`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      data: toJsonSafe(updated),
      message: `Đã cập nhật phụ tùng [${nextName}] thành công!`,
    });
  } catch (error) {
    console.error('Error updating spare part:', error);
    return res.status(500).json({ success: false, message: 'Không thể cập nhật phụ tùng!' });
  }
};

export const deleteSparePart = async (req: AuthenticatedRequest, res: Response) => {
  const id = parsePositiveIntId(req.params.id);
  if (!id) {
    return res.status(400).json({ success: false, message: 'ID phụ tùng không hợp lệ' });
  }

  try {
    await ensureSparePartTables();
    const rows = await prisma.$queryRaw<SparePartRow[]>`
      SELECT * FROM "SparePart" WHERE "id" = ${id} LIMIT 1
    `;
    const existing = rows[0];
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy phụ tùng' });
    }

    await prisma.$executeRaw`DELETE FROM "SparePart" WHERE "id" = ${id}`;

    await logServerActivity({
      actionType: 'DELETE',
      description: `Xóa phụ tùng: [${existing.name}] tại chi nhánh [${existing.branch}]`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      message: `Đã xóa phụ tùng [${existing.name}]!`,
    });
  } catch (error) {
    console.error('Error deleting spare part:', error);
    return res.status(500).json({ success: false, message: 'Không thể xóa phụ tùng!' });
  }
};

export const importSparePartStock = async (req: AuthenticatedRequest, res: Response) => {
  const id = parsePositiveIntId(req.params.id);
  if (!id) {
    return res.status(400).json({ success: false, message: 'ID phụ tùng không hợp lệ' });
  }

  const parsed = sparePartImportSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu nhập kho không hợp lệ',
    });
  }

  const { quantity, unit_price, note } = parsed.data;
  const actorName = req.user?.fullName || 'Kế toán';

  try {
    await ensureSparePartTables();

    const updated = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<SparePartRow[]>`
        SELECT * FROM "SparePart" WHERE "id" = ${id} LIMIT 1
      `;
      const part = rows[0];
      if (!part) return null;

      const finalCostPrice = unit_price !== undefined ? unit_price : Number(part.cost_price);
      const updatedRows = await tx.$queryRaw<SparePartRow[]>`
        UPDATE "SparePart"
        SET "stock_qty" = "stock_qty" + ${quantity},
            "cost_price" = ${finalCostPrice},
            "updated_at" = NOW()
        WHERE "id" = ${id}
        RETURNING *
      `;

      const totalAmount = BigInt(quantity) * BigInt(finalCostPrice);
      await tx.$executeRaw`
        INSERT INTO "SparePartLog" ("part_id", "part_code", "part_name", "category", "unit", "branch", "type", "quantity", "unit_price", "total_amount", "note", "created_by")
        VALUES (
          ${part.id},
          ${part.code},
          ${part.name},
          ${part.category},
          ${part.unit},
          ${part.branch},
          'import',
          ${quantity},
          ${finalCostPrice},
          ${totalAmount},
          ${note || `Nhập kho +${quantity} ${part.unit}`},
          ${actorName}
        )
      `;

      return updatedRows[0];
    });

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy phụ tùng!' });
    }

    await logServerActivity({
      actionType: 'IMPORT',
      description: `Nhập kho phụ tùng: [${updated.name}] (${updated.branch}) +${quantity} ${updated.unit} (Tồn mới: ${updated.stock_qty})`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      data: toJsonSafe(updated),
      message: `Đã nhập kho +${quantity} ${updated.unit} [${updated.name}]! Tồn hiện tại: ${updated.stock_qty}.`,
    });
  } catch (error) {
    console.error('Error importing spare part:', error);
    return res.status(500).json({ success: false, message: 'Lỗi khi nhập kho phụ tùng!' });
  }
};

export const sellSparePart = async (req: AuthenticatedRequest, res: Response) => {
  const id = parsePositiveIntId(req.params.id);
  if (!id) {
    return res.status(400).json({ success: false, message: 'ID phụ tùng không hợp lệ' });
  }

  const parsed = sparePartSellSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu xuất bán không hợp lệ',
    });
  }

  const { sale_type, quantity, unit_price, seller_name, customer_name, customer_phone, note } =
    parsed.data;
  const actorName = req.user?.fullName || 'Nhân viên';
  const finalSellerName = (seller_name && seller_name.trim()) || actorName;

  try {
    await ensureSparePartTables();

    const result = await prisma.$transaction(async (tx) => {
      const existingRows = await tx.$queryRaw<SparePartRow[]>`
        SELECT * FROM "SparePart" WHERE "id" = ${id} LIMIT 1
      `;
      const existing = existingRows[0];
      if (!existing) {
        return { status: 'not_found' as const };
      }

      // Enforce per-branch deduction: branch staff may only deduct stock from their own branch
      if (req.user?.role !== 'admin') {
        const userBranch = normalizeBranchName(req.user?.branch);
        const partBranch = normalizeBranchName(existing.branch);
        if (userBranch !== partBranch) {
          return { status: 'wrong_branch' as const, userBranch, partBranch };
        }
      }

      if (Number(existing.stock_qty) < quantity) {
        return { status: 'insufficient' as const, available: Number(existing.stock_qty), unit: existing.unit };
      }

      // Atomic deduction guarded by stock_qty >= quantity
      const updatedRows = await tx.$queryRaw<SparePartRow[]>`
        UPDATE "SparePart"
        SET "stock_qty" = "stock_qty" - ${quantity},
            "updated_at" = NOW()
        WHERE "id" = ${id} AND "stock_qty" >= ${quantity}
        RETURNING *
      `;
      const updated = updatedRows[0];
      if (!updated) {
        return { status: 'insufficient' as const, available: 0, unit: existing.unit };
      }

      const defaultPrice =
        sale_type === 'sale_wholesale' ? Number(existing.wholesale_price) : Number(existing.retail_price);
      const finalUnitPrice = unit_price !== undefined ? unit_price : defaultPrice;
      const totalAmount = BigInt(quantity) * BigInt(finalUnitPrice);
      const saleLabel = sale_type === 'sale_wholesale' ? 'Bán đại lý' : 'Bán lẻ';

      await tx.$executeRaw`
        INSERT INTO "SparePartLog" ("part_id", "part_code", "part_name", "category", "unit", "branch", "type", "quantity", "unit_price", "total_amount", "customer_name", "customer_phone", "note", "created_by")
        VALUES (
          ${existing.id},
          ${existing.code},
          ${existing.name},
          ${existing.category},
          ${existing.unit},
          ${existing.branch},
          ${sale_type},
          ${quantity},
          ${finalUnitPrice},
          ${totalAmount},
          ${customer_name},
          ${customer_phone},
          ${note || `${saleLabel} ${quantity} ${existing.unit}`},
          ${finalSellerName}
        )
      `;

      return { status: 'ok' as const, updated, finalUnitPrice, totalAmount: Number(totalAmount), saleLabel };
    });

    if (result.status === 'not_found') {
      return res.status(404).json({ success: false, message: 'Không tìm thấy phụ tùng!' });
    }
    if (result.status === 'wrong_branch') {
      return res.status(403).json({
        success: false,
        message: `Bạn thuộc chi nhánh [${result.userBranch}] nên chỉ được xuất bán trừ kho [${result.userBranch}] (không thể trừ kho [${result.partBranch}])!`,
      });
    }
    if (result.status === 'insufficient') {
      return res.status(400).json({
        success: false,
        message: `Tồn kho không đủ! Hiện chỉ còn ${result.available} ${result.unit}.`,
      });
    }

    await logServerActivity({
      actionType: 'SALE',
      description: `${result.saleLabel} phụ tùng: [${result.updated.name}] (${result.updated.branch}) x${quantity} ${result.updated.unit} - Người bán: [${finalSellerName}] - Thành tiền: ${result.totalAmount.toLocaleString('vi-VN')}đ (Tồn còn: ${result.updated.stock_qty})`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      data: toJsonSafe(result.updated),
      totalAmount: result.totalAmount,
      message: `Đã xuất ${result.saleLabel.toLowerCase()} ${quantity} ${result.updated.unit} [${result.updated.name}] (Người bán: ${finalSellerName})! Tồn còn: ${result.updated.stock_qty}.`,
    });
  } catch (error) {
    console.error('Error selling spare part:', error);
    return res.status(500).json({ success: false, message: 'Lỗi khi xuất bán phụ tùng!' });
  }
};

export const transferSparePart = async (req: AuthenticatedRequest, res: Response) => {
  const id = parsePositiveIntId(req.params.id);
  if (!id) {
    return res.status(400).json({ success: false, message: 'ID phụ tùng không hợp lệ' });
  }

  const parsed = sparePartTransferSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu chuyển kho không hợp lệ',
    });
  }

  const targetBranch = normalizeBranchName(parsed.data.to_branch);
  const { quantity, note } = parsed.data;
  const actorName = req.user?.fullName || 'Nhân viên';

  try {
    await ensureSparePartTables();

    const result = await prisma.$transaction(async (tx) => {
      const sourceRows = await tx.$queryRaw<SparePartRow[]>`
        SELECT * FROM "SparePart" WHERE "id" = ${id} LIMIT 1
      `;
      const source = sourceRows[0];
      if (!source) {
        return { status: 'not_found' as const };
      }

      const sourceBranch = normalizeBranchName(source.branch);
      if (req.user?.role !== 'admin') {
        const userBranch = normalizeBranchName(req.user?.branch);
        if (userBranch !== sourceBranch) {
          return { status: 'wrong_branch' as const, userBranch, sourceBranch };
        }
      }

      if (sourceBranch === targetBranch) {
        return { status: 'same_branch' as const };
      }

      if (Number(source.stock_qty) < quantity) {
        return { status: 'insufficient' as const, available: Number(source.stock_qty), unit: source.unit };
      }

      const deductedRows = await tx.$queryRaw<SparePartRow[]>`
        UPDATE "SparePart"
        SET "stock_qty" = "stock_qty" - ${quantity},
            "updated_at" = NOW()
        WHERE "id" = ${id} AND "stock_qty" >= ${quantity}
        RETURNING *
      `;
      const updatedSource = deductedRows[0];
      if (!updatedSource) {
        return { status: 'insufficient' as const, available: 0, unit: source.unit };
      }

      // Locate matching part at destination branch by code (if present) or case-insensitive name
      const destRows = source.code
        ? await tx.$queryRaw<SparePartRow[]>`
            SELECT * FROM "SparePart"
            WHERE "branch" = ${targetBranch}
              AND (LOWER(COALESCE("code", '')) = LOWER(${source.code}) OR LOWER("name") = LOWER(${source.name}))
            LIMIT 1
          `
        : await tx.$queryRaw<SparePartRow[]>`
            SELECT * FROM "SparePart"
            WHERE "branch" = ${targetBranch} AND LOWER("name") = LOWER(${source.name})
            LIMIT 1
          `;

      if (destRows.length > 0) {
        await tx.$executeRaw`
          UPDATE "SparePart"
          SET "stock_qty" = "stock_qty" + ${quantity},
              "updated_at" = NOW()
          WHERE "id" = ${destRows[0].id}
        `;
      } else {
        await tx.$executeRaw`
          INSERT INTO "SparePart" ("code", "name", "category", "unit", "branch", "retail_price", "wholesale_price", "cost_price", "stock_qty", "min_stock", "note")
          VALUES (
            ${source.code},
            ${source.name},
            ${source.category},
            ${source.unit},
            ${targetBranch},
            ${source.retail_price},
            ${source.wholesale_price},
            ${source.cost_price},
            ${quantity},
            ${source.min_stock},
            ${source.note}
          )
        `;
      }

      await tx.$executeRaw`
        INSERT INTO "SparePartLog" ("part_id", "part_code", "part_name", "category", "unit", "branch", "to_branch", "type", "quantity", "unit_price", "total_amount", "note", "created_by")
        VALUES (
          ${source.id},
          ${source.code},
          ${source.name},
          ${source.category},
          ${source.unit},
          ${sourceBranch},
          ${targetBranch},
          'transfer',
          ${quantity},
          0,
          0,
          ${note || `Chuyển ${quantity} ${source.unit} từ ${sourceBranch} sang ${targetBranch}`},
          ${actorName}
        )
      `;

      return { status: 'ok' as const, updatedSource, sourceBranch };
    });

    if (result.status === 'not_found') {
      return res.status(404).json({ success: false, message: 'Không tìm thấy phụ tùng!' });
    }
    if (result.status === 'wrong_branch') {
      return res.status(403).json({
        success: false,
        message: `Bạn chỉ được chuyển kho xuất phát từ chi nhánh [${result.userBranch}]!`,
      });
    }
    if (result.status === 'same_branch') {
      return res.status(400).json({ success: false, message: 'Chi nhánh nhận phải khác chi nhánh hiện tại!' });
    }
    if (result.status === 'insufficient') {
      return res.status(400).json({
        success: false,
        message: `Tồn kho không đủ để chuyển! Hiện chỉ còn ${result.available} ${result.unit}.`,
      });
    }

    await logServerActivity({
      actionType: 'TRANSFER',
      description: `Chuyển kho phụ tùng [${result.updatedSource.name}]: ${quantity} ${result.updatedSource.unit} từ [${result.sourceBranch}] sang [${targetBranch}]`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      data: toJsonSafe(result.updatedSource),
      message: `Đã chuyển ${quantity} ${result.updatedSource.unit} [${result.updatedSource.name}] từ ${result.sourceBranch} sang ${targetBranch}!`,
    });
  } catch (error) {
    console.error('Error transferring spare part:', error);
    return res.status(500).json({ success: false, message: 'Lỗi khi chuyển kho phụ tùng!' });
  }
};

export const syncCustomerBatteryOrders = async (req: AuthenticatedRequest, res: Response) => {
  const parsed = sparePartSyncOrdersSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Ngày đồng bộ không hợp lệ',
    });
  }

  try {
    await ensureSparePartTables();

    // Default to today in Asia/Ho_Chi_Minh if fromDate is omitted
    const vnToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
    const fromDateStr = parsed.data.fromDate || vnToday;
    const startDate = new Date(`${fromDateStr}T00:00:00+07:00`);

    const [recentCustomers, syncedLogRows] = await Promise.all([
      prisma.customer.findMany({
        where: { createdAt: { gte: startDate } },
        orderBy: { id: 'asc' },
      }),
      prisma.$queryRaw<{ customer_id: number }[]>`
        SELECT "customer_id" FROM "SparePartLog"
        WHERE "customer_id" IS NOT NULL
      `,
    ]);

    const syncedSet = new Set<number>(syncedLogRows.map((r) => Number(r.customer_id)));

    const batteryOrders = recentCustomers.filter(
      (c) => !syncedSet.has(c.id) && isBatteryOnlyOrder({ vehicleName: c.vehicleName })
    );

    let syncedCount = 0;
    let unmatchedCount = 0;
    let insufficientCount = 0;
    const details: string[] = [];

    for (const order of batteryOrders) {
      const syncRes = await tryDeductSparePartByCustomerOrder({
        customerId: order.id,
        fullName: order.fullName,
        phone: order.phone,
        branchName: order.branchName,
        vehicleName: order.vehicleName,
        color: order.color,
        price: order.price,
        staffName: order.staffName,
        actorName: req.user?.fullName || 'Đồng bộ thủ công',
      });

      if (syncRes.deducted) {
        syncedCount += 1;
        if (syncRes.message) details.push(`#${order.id} (${order.fullName}): ${syncRes.message}`);
      } else if (syncRes.insufficientStock) {
        insufficientCount += 1;
        if (syncRes.message) details.push(`#${order.id} (${order.fullName}): ${syncRes.message}`);
      } else if (!syncRes.alreadySynced) {
        unmatchedCount += 1;
        if (syncRes.message) details.push(`#${order.id} (${order.fullName}): ${syncRes.message}`);
      }
    }

    if (syncedCount > 0) {
      await logServerActivity({
        actionType: 'SALE',
        description: `Đồng bộ ${syncedCount} đơn khách mua Acquy (từ ${fromDateStr}) trừ kho phụ tùng`,
        user: req.user,
        req,
      });
    }

    return res.status(200).json({
      success: true,
      syncedCount,
      unmatchedCount,
      insufficientCount,
      details,
      message:
        syncedCount > 0
          ? `Đã đồng bộ và trừ kho ${syncedCount} đơn khách mua Acquy!`
          : batteryOrders.length === 0
          ? `Không có đơn khách mua Acquy mới nào chưa trừ kho từ ngày ${fromDateStr}.`
          : `Chưa khớp được đơn nào (${unmatchedCount} chưa khớp tên/chi nhánh, ${insufficientCount} thiếu tồn).`,
    });
  } catch (error) {
    console.error('Error syncing customer battery orders:', error);
    return res.status(500).json({ success: false, message: 'Lỗi khi đồng bộ đơn khách mua Acquy!' });
  }
};

export const getSparePartsAnalytics = async (req: AuthenticatedRequest, res: Response) => {
  const mode = req.query.mode === 'day' ? 'day' : 'month';
  const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  const rawBranch = typeof req.query.branch === 'string' ? req.query.branch.trim() : 'all';
  const branch = rawBranch === 'all' ? 'all' : normalizeBranchName(rawBranch);

  if (mode === 'day' && !/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    return res.status(400).json({ success: false, message: 'Ngày không hợp lệ (YYYY-MM-DD)' });
  }
  if (mode === 'month' && !/^\d{4}-\d{2}$/.test(rawDate)) {
    return res.status(400).json({ success: false, message: 'Tháng không hợp lệ (YYYY-MM)' });
  }

  try {
    await ensureSparePartTables();

    const startDate =
      mode === 'day'
        ? new Date(`${rawDate}T00:00:00+07:00`)
        : new Date(`${rawDate}-01T00:00:00+07:00`);

    const endDate = new Date(startDate);
    if (mode === 'day') {
      endDate.setUTCDate(endDate.getUTCDate() + 1);
    } else {
      endDate.setUTCMonth(endDate.getUTCMonth() + 1);
    }

    const [logs, allParts] = await Promise.all([
      branch !== 'all'
        ? prisma.$queryRaw<SparePartLogRow[]>`
            SELECT * FROM "SparePartLog"
            WHERE "created_at" >= ${startDate} AND "created_at" < ${endDate}
              AND ("branch" = ${branch} OR "to_branch" = ${branch})
            ORDER BY "created_at" DESC
          `
        : prisma.$queryRaw<SparePartLogRow[]>`
            SELECT * FROM "SparePartLog"
            WHERE "created_at" >= ${startDate} AND "created_at" < ${endDate}
            ORDER BY "created_at" DESC
          `,
      branch !== 'all'
        ? prisma.$queryRaw<SparePartRow[]>`
            SELECT * FROM "SparePart"
            WHERE "branch" = ${branch}
            ORDER BY "stock_qty" ASC, "name" ASC
          `
        : prisma.$queryRaw<SparePartRow[]>`
            SELECT * FROM "SparePart"
            ORDER BY "stock_qty" ASC, "name" ASC
          `,
    ]);

    let totalSoldQty = 0;
    let totalRevenue = 0;
    let retailQty = 0;
    let retailRevenue = 0;
    let wholesaleQty = 0;
    let wholesaleRevenue = 0;
    let totalImportedQty = 0;
    let totalTransferredQty = 0;

    const branchMap = new Map<
      string,
      { branch: string; soldQty: number; retailRevenue: number; wholesaleRevenue: number; totalRevenue: number; importedQty: number }
    >();

    const partMap = new Map<
      string,
      {
        partName: string;
        partCode: string;
        category: string;
        unit: string;
        branch: string;
        soldQty: number;
        retailQty: number;
        wholesaleQty: number;
        revenue: number;
      }
    >();

    for (const log of logs) {
      const qty = Number(log.quantity) || 0;
      const amt = Number(log.total_amount) || 0;
      const bKey = normalizeBranchName(log.branch);

      if (log.type === 'transfer') {
        totalTransferredQty += qty;
        continue;
      }

      if (branch !== 'all' && bKey !== branch) {
        continue;
      }

      const bStat = branchMap.get(bKey) || {
        branch: bKey,
        soldQty: 0,
        retailRevenue: 0,
        wholesaleRevenue: 0,
        totalRevenue: 0,
        importedQty: 0,
      };

      if (log.type === 'import') {
        totalImportedQty += qty;
        bStat.importedQty += qty;
        branchMap.set(bKey, bStat);
        continue;
      }

      if (log.type === 'sale_retail' || log.type === 'sale_wholesale') {
        totalSoldQty += qty;
        totalRevenue += amt;
        bStat.soldQty += qty;
        bStat.totalRevenue += amt;

        if (log.type === 'sale_retail') {
          retailQty += qty;
          retailRevenue += amt;
          bStat.retailRevenue += amt;
        } else {
          wholesaleQty += qty;
          wholesaleRevenue += amt;
          bStat.wholesaleRevenue += amt;
        }
        branchMap.set(bKey, bStat);

        const pKey = `${log.part_name.toLowerCase()}__${bKey}`;
        const pStat = partMap.get(pKey) || {
          partName: log.part_name,
          partCode: log.part_code || '---',
          category: log.category || 'Khác',
          unit: log.unit || 'Cái',
          branch: bKey,
          soldQty: 0,
          retailQty: 0,
          wholesaleQty: 0,
          revenue: 0,
        };
        pStat.soldQty += qty;
        pStat.revenue += amt;
        if (log.type === 'sale_retail') pStat.retailQty += qty;
        else pStat.wholesaleQty += qty;
        partMap.set(pKey, pStat);
      }
    }

    const lowStockItems = allParts.filter((p) => Number(p.stock_qty) <= Number(p.min_stock));
    const branchSummary = Array.from(branchMap.values()).sort((a, b) => b.totalRevenue - a.totalRevenue);
    const partSummary = Array.from(partMap.values()).sort((a, b) => b.soldQty - a.soldQty);

    return res.status(200).json({
      success: true,
      data: {
        totalSoldQty,
        totalRevenue,
        retailQty,
        retailRevenue,
        wholesaleQty,
        wholesaleRevenue,
        totalImportedQty,
        totalTransferredQty,
        lowStockCount: lowStockItems.length,
        lowStockItems: toJsonSafe(lowStockItems),
        branchSummary,
        partSummary,
        transactions: toJsonSafe(logs),
      },
    });
  } catch (error) {
    console.error('Error loading spare parts analytics:', error);
    return res.status(500).json({ success: false, message: 'Không thể tải báo cáo doanh thu phụ tùng!' });
  }
};

export const batchImportSpareParts = async (req: AuthenticatedRequest, res: Response) => {
  const parsed = sparePartBatchImportSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu nhập Excel phụ tùng không hợp lệ',
    });
  }

  const { branch: defaultBranchRaw, mode, items } = parsed.data;
  const fallbackBranch = normalizeBranchName(defaultBranchRaw || req.user?.branch || 'Chợ Mới');
  const actorName = req.user?.fullName || 'Quản trị';

  try {
    await ensureSparePartTables();

    const summary = await prisma.$transaction(async (tx) => {
      const existingParts = await tx.$queryRaw<SparePartRow[]>`
        SELECT "id", "code", "name", "category", "unit", "branch", "retail_price", "wholesale_price", "cost_price", "stock_qty", "min_stock", "note"
        FROM "SparePart"
      `;

      const byBranchAndName = new Map<string, SparePartRow>();
      const byBranchAndCode = new Map<string, SparePartRow>();

      const registerPart = (part: SparePartRow) => {
        const bKey = normalizeBranchName(part.branch).toLowerCase();
        byBranchAndName.set(`${bKey}__${part.name.trim().toLowerCase()}`, part);
        if (part.code && part.code.trim()) {
          byBranchAndCode.set(`${bKey}__${part.code.trim().toLowerCase()}`, part);
        }
      };

      for (const p of existingParts) {
        registerPart(p);
      }

      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;

      for (const item of items) {
        const canonicalBranch = normalizeBranchName(item.branch || fallbackBranch);
        const bKey = canonicalBranch.toLowerCase();
        const nameKey = `${bKey}__${item.name.trim().toLowerCase()}`;
        const codeKey = item.code && item.code.trim() ? `${bKey}__${item.code.trim().toLowerCase()}` : null;

        const existing = (codeKey && byBranchAndCode.get(codeKey)) || byBranchAndName.get(nameKey);

        if (!existing) {
          const inserted = await tx.$queryRaw<SparePartRow[]>`
            INSERT INTO "SparePart" ("code", "name", "category", "unit", "branch", "retail_price", "wholesale_price", "cost_price", "stock_qty", "min_stock", "note")
            VALUES (
              ${item.code || null},
              ${item.name},
              ${item.category},
              ${item.unit},
              ${canonicalBranch},
              ${item.retail_price},
              ${item.wholesale_price},
              ${item.cost_price},
              ${item.stock_qty},
              ${item.min_stock},
              ${item.note || null}
            )
            RETURNING *
          `;
          const created = inserted[0];
          registerPart(created);

          if (item.stock_qty > 0) {
            const unitPrice = item.cost_price || 0;
            const totalAmount = BigInt(item.stock_qty) * BigInt(unitPrice);
            await tx.$executeRaw`
              INSERT INTO "SparePartLog" ("part_id", "part_code", "part_name", "category", "unit", "branch", "type", "quantity", "unit_price", "total_amount", "note", "created_by")
              VALUES (
                ${created.id},
                ${created.code},
                ${created.name},
                ${created.category},
                ${created.unit},
                ${canonicalBranch},
                'import',
                ${item.stock_qty},
                ${unitPrice},
                ${totalAmount},
                ${item.note || 'Nhập nhanh từ Excel'},
                ${actorName}
              )
            `;
          }
          createdCount += 1;
          continue;
        }

        if (mode === 'create_only') {
          skippedCount += 1;
          continue;
        }

        const oldQty = Number(existing.stock_qty) || 0;
        const newQty = mode === 'upsert_add' ? oldQty + item.stock_qty : item.stock_qty;
        const nextRetail = item.retail_price > 0 ? item.retail_price : Number(existing.retail_price) || 0;
        const nextWholesale =
          item.wholesale_price > 0 ? item.wholesale_price : Number(existing.wholesale_price) || 0;
        const nextCost = item.cost_price > 0 ? item.cost_price : Number(existing.cost_price) || 0;
        const nextCategory =
          item.category && item.category !== 'Khác' ? item.category : existing.category;
        const nextUnit = item.unit && item.unit !== 'Cái' ? item.unit : existing.unit;
        const nextNote = item.note ? item.note : existing.note;

        await tx.$executeRaw`
          UPDATE "SparePart"
          SET
            "code" = COALESCE(${item.code || null}, "code"),
            "category" = ${nextCategory},
            "unit" = ${nextUnit},
            "retail_price" = ${nextRetail},
            "wholesale_price" = ${nextWholesale},
            "cost_price" = ${nextCost},
            "stock_qty" = ${newQty},
            "note" = ${nextNote || null},
            "updated_at" = CURRENT_TIMESTAMP
          WHERE "id" = ${existing.id}
        `;

        existing.stock_qty = newQty;
        existing.retail_price = nextRetail;
        existing.wholesale_price = nextWholesale;
        existing.cost_price = nextCost;

        if (newQty !== oldQty) {
          const isAdd = mode === 'upsert_add' && item.stock_qty > 0;
          const logType = isAdd ? 'import' : 'adjust';
          const logQty = isAdd ? item.stock_qty : Math.abs(newQty - oldQty);
          const logPrice = isAdd ? nextCost : 0;
          const totalAmount = BigInt(logQty) * BigInt(logPrice);
          const logNote = isAdd
            ? `Nhập thêm từ Excel (+${item.stock_qty})`
            : `Cập nhật tồn Excel: ${oldQty} → ${newQty}${item.note ? ` (${item.note})` : ''}`;

          await tx.$executeRaw`
            INSERT INTO "SparePartLog" ("part_id", "part_code", "part_name", "category", "unit", "branch", "type", "quantity", "unit_price", "total_amount", "note", "created_by")
            VALUES (
              ${existing.id},
              ${existing.code},
              ${existing.name},
              ${nextCategory},
              ${nextUnit},
              ${existing.branch},
              ${logType},
              ${logQty},
              ${logPrice},
              ${totalAmount},
              ${logNote},
              ${actorName}
            )
          `;
        }

        updatedCount += 1;
      }

      return { createdCount, updatedCount, skippedCount };
    });

    await logServerActivity({
      actionType: 'IMPORT',
      description: `Nhập Excel phụ tùng (${fallbackBranch}): tạo mới ${summary.createdCount}, cập nhật ${summary.updatedCount}, bỏ qua ${summary.skippedCount}`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      ...summary,
      message: `Nhập Excel thành công (${fallbackBranch}): Thêm mới ${summary.createdCount}, Cập nhật ${summary.updatedCount}${summary.skippedCount > 0 ? `, Bỏ qua ${summary.skippedCount}` : ''}.`,
    });
  } catch (error) {
    console.error('Error batch importing spare parts:', error);
    return res.status(500).json({ success: false, message: 'Lỗi khi nhập hàng loạt phụ tùng từ Excel!' });
  }
};
