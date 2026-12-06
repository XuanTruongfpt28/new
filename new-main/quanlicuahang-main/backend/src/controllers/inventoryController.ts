import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middlewares/auth';
import { logServerActivity } from '../utils/activityLogger';
import { toJsonSafe } from '../utils/jsonSafe';
import {
  inventoryBatchDeleteSchema,
  inventoryBatchImportSchema,
  inventoryBatchTransferSchema,
  inventoryCreateSchema,
  inventoryTransferSchema,
  parsePositiveIntId,
} from '../utils/validation';

interface InventoryRow {
  id: number;
  frame_number: string;
  battery_number: string | null;
  branch: string;
  brand: string;
  model: string;
  color: string;
  status: 'in_stock' | 'sold' | 'transferring';
  imported_at: Date | string | null;
  updated_at: Date | string | null;
}

const cleanFrameStr = (str?: string | null): string => {
  if (!str) return '';
  return str.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().trim();
};

export const getInventoryOverview = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const includeLogs = req.query.includeLogs !== '0';

    const itemsPromise = prisma.$queryRaw<InventoryRow[]>`
      SELECT "id", "frame_number", "battery_number", "branch", "brand", "model", "color", "status", "imported_at", "updated_at"
      FROM "Inventory"
      ORDER BY "id" DESC
    `;

    const logsPromise = includeLogs
      ? prisma.$queryRaw<Record<string, unknown>[]>`
          SELECT "id", "type", "brand", "model", "color", "from_branch", "to_branch", "note", "created_by", "created_at"
          FROM "InventoryLog"
          ORDER BY "created_at" DESC
          LIMIT 50
        `
      : Promise.resolve(null);

    const [items, logs] = await Promise.all([itemsPromise, logsPromise]);

    return res.status(200).json({
      success: true,
      data: {
        items: toJsonSafe(items),
        logs: logs ? toJsonSafe(logs) : undefined,
      },
    });
  } catch (error) {
    console.error('Error loading inventory:', error);
    return res.status(500).json({ success: false, message: 'Không thể tải danh sách xe tồn kho!' });
  }
};

export const createInventoryItem = async (req: AuthenticatedRequest, res: Response) => {
  const parsed = inventoryCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu nhập xe không hợp lệ',
    });
  }

  const { branch, brand, model, color, frame_number, battery_number, note } = parsed.data;
  const actorName = req.user?.fullName || 'Nhân viên';

  try {
    const existing = await prisma.$queryRaw<{ id: number }[]>`
      SELECT "id" FROM "Inventory"
      WHERE "frame_number" = ${frame_number}
      LIMIT 1
    `;

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: `Số khung [${frame_number}] đã tồn tại trong hệ thống!`,
      });
    }

    await prisma.$executeRaw`
      INSERT INTO "Inventory" ("frame_number", "battery_number", "branch", "brand", "model", "color", "status")
      VALUES (${frame_number}, ${battery_number || ''}, ${branch}, ${brand}, ${model}, ${color}, 'in_stock')
    `;

    await prisma.$executeRaw`
      INSERT INTO "InventoryLog" ("type", "brand", "model", "color", "quantity", "to_branch", "note", "created_by")
      VALUES ('import', ${brand}, ${model}, ${color}, 1, ${branch}, ${`Nhập xe SK: ${frame_number} - ${note || 'Nhập thủ công'}`}, ${actorName})
    `;

    await logServerActivity({
      actionType: 'IMPORT',
      description: `Nhập xe mới thủ công: [${frame_number}] (${brand} ${model}, màu ${color}) vào chi nhánh [${branch}]`,
      user: req.user,
      req,
    });

    return res.status(201).json({
      success: true,
      message: `Đã thêm xe ${brand} ${model} (SK: ${frame_number}) vào ${branch}!`,
    });
  } catch (error) {
    console.error('Error creating inventory item:', error);
    return res.status(500).json({ success: false, message: 'Lỗi khi thêm xe vào kho' });
  }
};

export const batchImportInventory = async (req: AuthenticatedRequest, res: Response) => {
  const parsed = inventoryBatchImportSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu lô nhập Excel không hợp lệ',
    });
  }

  const items = parsed.data.items;
  const actorName = req.user?.fullName || 'Nhân viên';

  try {
    await prisma.$transaction(async (tx) => {
      for (const row of items) {
        const existing = await tx.$queryRaw<{ id: number }[]>`
          SELECT "id" FROM "Inventory"
          WHERE "frame_number" = ${row.frame_number}
          LIMIT 1
        `;

        if (existing.length > 0) {
          await tx.$executeRaw`
            UPDATE "Inventory"
            SET "branch" = ${row.branch},
                "brand" = ${row.brand},
                "model" = ${row.model},
                "color" = ${row.color},
                "battery_number" = ${row.battery_number || ''},
                "status" = 'in_stock',
                "updated_at" = NOW()
            WHERE "id" = ${existing[0].id}
          `;
        } else {
          await tx.$executeRaw`
            INSERT INTO "Inventory" ("frame_number", "battery_number", "branch", "brand", "model", "color", "status")
            VALUES (${row.frame_number}, ${row.battery_number || ''}, ${row.branch}, ${row.brand}, ${row.model}, ${row.color}, 'in_stock')
          `;
        }

        await tx.$executeRaw`
          INSERT INTO "InventoryLog" ("type", "brand", "model", "color", "quantity", "to_branch", "note", "created_by")
          VALUES ('import', ${row.brand}, ${row.model}, ${row.color}, 1, ${row.branch}, ${`Nhập xe SK: ${row.frame_number} (${row.note || 'Nhập kho Excel'})`}, ${actorName})
        `;
      }
    });

    await logServerActivity({
      actionType: 'IMPORT',
      description: `Nhập kho bằng Excel: Nạp thành công ${items.length} xe vào hệ thống`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      count: items.length,
      message: `Đã nạp thành công ${items.length} xe theo số khung vào kho!`,
    });
  } catch (error) {
    console.error('Error batch importing inventory:', error);
    return res.status(500).json({ success: false, message: 'Lỗi khi lưu dữ liệu nhập kho' });
  }
};

export const toggleInventoryStatus = async (req: AuthenticatedRequest, res: Response) => {
  const id = parsePositiveIntId(req.params.id);
  if (!id) {
    return res.status(400).json({ success: false, message: 'ID không hợp lệ' });
  }

  try {
    const rows = await prisma.$queryRaw<InventoryRow[]>`
      SELECT * FROM "Inventory" WHERE "id" = ${id} LIMIT 1
    `;
    const record = rows[0];
    if (!record) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy xe trong kho' });
    }

    const newStatus = record.status === 'in_stock' ? 'sold' : 'in_stock';
    await prisma.$executeRaw`
      UPDATE "Inventory"
      SET "status" = ${newStatus}, "updated_at" = NOW()
      WHERE "id" = ${id}
    `;

    await logServerActivity({
      actionType: 'STATUS_CHANGE',
      description: `Đổi trạng thái xe [${record.frame_number}] (${record.brand} ${record.model}) sang: ${newStatus === 'in_stock' ? 'TRONG KHO' : 'ĐÃ BÁN'}`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      status: newStatus,
      message: `Đã đổi xe [${record.frame_number}] thành: ${newStatus === 'in_stock' ? 'TRONG KHO' : 'ĐÃ BÁN'}`,
    });
  } catch (error) {
    console.error('Error toggling inventory status:', error);
    return res.status(500).json({ success: false, message: 'Lỗi khi đổi trạng thái xe' });
  }
};

export const transferInventoryItem = async (req: AuthenticatedRequest, res: Response) => {
  const parsed = inventoryTransferSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu luân chuyển không hợp lệ',
    });
  }

  const { frame_number, toBranch, note } = parsed.data;
  const actorName = req.user?.fullName || 'Nhân viên';

  try {
    const rows = await prisma.$queryRaw<InventoryRow[]>`
      SELECT * FROM "Inventory" WHERE "frame_number" = ${frame_number} LIMIT 1
    `;
    const item = rows[0];
    if (!item) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy xe với số khung này!' });
    }

    if (item.branch === toBranch) {
      return res.status(400).json({
        success: false,
        message: 'Chi nhánh nhận phải khác chi nhánh hiện tại của xe!',
      });
    }

    const fromBranch = item.branch;

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        UPDATE "Inventory"
        SET "branch" = ${toBranch}, "updated_at" = NOW()
        WHERE "id" = ${item.id}
      `;

      await tx.$executeRaw`
        INSERT INTO "InventoryLog" ("type", "brand", "model", "color", "quantity", "from_branch", "to_branch", "note", "created_by")
        VALUES ('transfer', ${item.brand}, ${item.model}, ${item.color}, 1, ${fromBranch}, ${toBranch}, ${`Chuyển xe SK: ${frame_number} (${note || 'Điều tiết kho'})`}, ${actorName})
      `;
    });

    await logServerActivity({
      actionType: 'TRANSFER',
      description: `Luân chuyển xe [${frame_number}] (${item.brand} ${item.model}) từ [${fromBranch}] sang [${toBranch}]`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      message: `Đã chuyển xe số khung [${frame_number}] từ ${fromBranch} sang ${toBranch}!`,
    });
  } catch (error) {
    console.error('Error transferring inventory:', error);
    return res.status(500).json({ success: false, message: 'Lỗi khi luân chuyển xe' });
  }
};

export const batchTransferInventory = async (req: AuthenticatedRequest, res: Response) => {
  const parsed = inventoryBatchTransferSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu luân chuyển hàng loạt không hợp lệ',
    });
  }

  const { ids, toBranch, note } = parsed.data;
  const actorName = req.user?.fullName || 'Nhân viên';

  try {
    const items = await prisma.$queryRaw<InventoryRow[]>`
      SELECT * FROM "Inventory" WHERE "id" = ANY(${ids}::bigint[])
    `;

    if (items.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy xe nào để luân chuyển' });
    }

    await prisma.$transaction(async (tx) => {
      for (const item of items) {
        if (item.branch === toBranch) continue;
        await tx.$executeRaw`
          UPDATE "Inventory"
          SET "branch" = ${toBranch}, "updated_at" = NOW()
          WHERE "id" = ${item.id}
        `;
        await tx.$executeRaw`
          INSERT INTO "InventoryLog" ("type", "brand", "model", "color", "quantity", "from_branch", "to_branch", "note", "created_by")
          VALUES ('transfer', ${item.brand}, ${item.model}, ${item.color}, 1, ${item.branch}, ${toBranch}, ${`Chuyển hàng loạt xe SK: ${item.frame_number} (${note || 'Điều chuyển lô'})`}, ${actorName})
        `;
      }
    });

    const transferredFrames = items.map((v) => v.frame_number).join(', ');
    await logServerActivity({
      actionType: 'TRANSFER',
      description: `Luân chuyển hàng loạt ${items.length} xe [${transferredFrames}] sang chi nhánh [${toBranch}]`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      message: `Đã chuyển thành công ${items.length} xe sang ${toBranch}!`,
    });
  } catch (error) {
    console.error('Error batch transferring inventory:', error);
    return res.status(500).json({ success: false, message: 'Lỗi khi chuyển kho hàng loạt' });
  }
};

export const deleteInventoryItem = async (req: AuthenticatedRequest, res: Response) => {
  const id = parsePositiveIntId(req.params.id);
  if (!id) {
    return res.status(400).json({ success: false, message: 'ID không hợp lệ' });
  }

  const actorName = req.user?.fullName || 'Nhân viên';

  try {
    const rows = await prisma.$queryRaw<InventoryRow[]>`
      SELECT * FROM "Inventory" WHERE "id" = ${id} LIMIT 1
    `;
    const item = rows[0];
    if (!item) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy xe trong kho' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        DELETE FROM "Inventory" WHERE "id" = ${id}
      `;
      await tx.$executeRaw`
        INSERT INTO "InventoryLog" ("type", "brand", "model", "color", "quantity", "from_branch", "note", "created_by")
        VALUES ('delete', ${item.brand}, ${item.model}, ${item.color}, 1, ${item.branch}, ${`Xóa xe số khung: ${item.frame_number}`}, ${actorName})
      `;
    });

    await logServerActivity({
      actionType: 'DELETE',
      description: `Xóa xe số khung [${item.frame_number}] (${item.brand} ${item.model}) tại chi nhánh [${item.branch}]`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      message: `Đã xóa xe số khung [${item.frame_number}] khỏi hệ thống!`,
    });
  } catch (error) {
    console.error('Error deleting inventory item:', error);
    return res.status(500).json({ success: false, message: 'Xóa thất bại' });
  }
};

export const batchDeleteInventory = async (req: AuthenticatedRequest, res: Response) => {
  const parsed = inventoryBatchDeleteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Danh sách ID xóa không hợp lệ',
    });
  }

  const { ids } = parsed.data;
  const actorName = req.user?.fullName || 'Nhân viên';

  try {
    const items = await prisma.$queryRaw<InventoryRow[]>`
      SELECT * FROM "Inventory" WHERE "id" = ANY(${ids}::bigint[])
    `;
    if (items.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy xe nào để xóa' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        DELETE FROM "Inventory" WHERE "id" = ANY(${ids}::bigint[])
      `;
      for (const item of items) {
        await tx.$executeRaw`
          INSERT INTO "InventoryLog" ("type", "brand", "model", "color", "quantity", "from_branch", "note", "created_by")
          VALUES ('delete', ${item.brand}, ${item.model}, ${item.color}, 1, ${item.branch}, ${`Xóa hàng loạt xe SK: ${item.frame_number}`}, ${actorName})
        `;
      }
    });

    const frameListStr = items.map((v) => v.frame_number).join(', ');
    await logServerActivity({
      actionType: 'DELETE',
      description: `Xóa hàng loạt ${items.length} xe số khung: [${frameListStr}]`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      count: items.length,
      message: `Đã xóa thành công ${items.length} xe!`,
    });
  } catch (error) {
    console.error('Error batch deleting inventory:', error);
    return res.status(500).json({ success: false, message: 'Lỗi khi xóa hàng loạt' });
  }
};

export const syncSoldInventory = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const [customers, stockItems] = await Promise.all([
      prisma.customer.findMany({
        select: { fullName: true, frameNumber: true },
      }),
      prisma.$queryRaw<InventoryRow[]>`
        SELECT * FROM "Inventory" WHERE "status" = 'in_stock'
      `,
    ]);

    if (customers.length === 0) {
      return res.status(200).json({
        success: true,
        matchedCount: 0,
        message: 'Chưa có dữ liệu đơn hàng nào!',
      });
    }

    const soldFrameMap = new Map<string, string>();
    for (const c of customers) {
      const clean = cleanFrameStr(c.frameNumber);
      if (clean && clean.length >= 5) {
        soldFrameMap.set(clean, c.fullName || 'Khách mua');
      }
    }

    const matchedToSold: { item: InventoryRow; customerName: string }[] = [];
    for (const inv of stockItems) {
      const invClean = cleanFrameStr(inv.frame_number);
      if (invClean && soldFrameMap.has(invClean)) {
        matchedToSold.push({ item: inv, customerName: soldFrameMap.get(invClean)! });
      }
    }

    if (matchedToSold.length === 0) {
      return res.status(200).json({
        success: true,
        matchedCount: 0,
        message: 'Không có xe mới nào khớp với danh sách đơn bán.',
      });
    }

    await prisma.$transaction(async (tx) => {
      for (const m of matchedToSold) {
        await tx.$executeRaw`
          UPDATE "Inventory"
          SET "status" = 'sold', "updated_at" = NOW()
          WHERE "id" = ${m.item.id}
        `;
        await tx.$executeRaw`
          INSERT INTO "InventoryLog" ("type", "brand", "model", "color", "quantity", "from_branch", "note", "created_by")
          VALUES ('sale', ${m.item.brand}, ${m.item.model}, ${m.item.color}, 1, ${m.item.branch}, ${`Đồng bộ chính xác bán xe SK: ${m.item.frame_number} cho khách ${m.customerName}`}, 'Hệ thống tự động')
        `;
      }
    });

    const matchedFrames = matchedToSold.map((m) => m.item.frame_number).join(', ');
    await logServerActivity({
      actionType: 'SALE',
      description: `Đồng bộ đơn bán: Cập nhật ${matchedToSold.length} xe sang ĐÃ BÁN [${matchedFrames}]`,
      user: req.user,
      req,
    });

    return res.status(200).json({
      success: true,
      matchedCount: matchedToSold.length,
      message: `Đã cập nhật chính xác ${matchedToSold.length} xe sang ĐÃ BÁN!`,
    });
  } catch (error) {
    console.error('Error syncing sold inventory:', error);
    return res.status(500).json({ success: false, message: 'Lỗi khi đồng bộ trạng thái kho' });
  }
};
