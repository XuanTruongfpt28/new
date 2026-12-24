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

  // Deduplicate by frame_number (keep latest row in file)
  const dedupedMap = new Map<string, (typeof parsed.data.items)[number]>();
  for (const row of parsed.data.items) {
    dedupedMap.set(row.frame_number, row);
  }
  const items = Array.from(dedupedMap.values());
  const actorName = req.user?.fullName || 'Nhân viên';

  try {
    const frameNumbers = items.map((r) => r.frame_number);

    await prisma.$transaction(
      async (tx) => {
        const existingRows = await tx.$queryRaw<{ id: number | bigint; frame_number: string }[]>`
          SELECT "id", "frame_number"
          FROM "Inventory"
          WHERE "frame_number" = ANY(${frameNumbers}::text[])
        `;

        const existingByFrame = new Map<string, number>();
        for (const row of existingRows) {
          existingByFrame.set(row.frame_number, Number(row.id));
        }

        const toUpdate: { id: number; row: (typeof items)[number] }[] = [];
        const toInsert: (typeof items)[number][] = [];

        for (const row of items) {
          const existingId = existingByFrame.get(row.frame_number);
          if (existingId !== undefined) {
            toUpdate.push({ id: existingId, row });
          } else {
            toInsert.push(row);
          }
        }

        if (toUpdate.length > 0) {
          const updateIds = toUpdate.map((u) => u.id);
          const updateBranches = toUpdate.map((u) => u.row.branch);
          const updateBrands = toUpdate.map((u) => u.row.brand);
          const updateModels = toUpdate.map((u) => u.row.model);
          const updateColors = toUpdate.map((u) => u.row.color);
          const updateBatteries = toUpdate.map((u) => u.row.battery_number || '');

          await tx.$executeRaw`
            UPDATE "Inventory" AS inv
            SET "branch" = v."branch",
                "brand" = v."brand",
                "model" = v."model",
                "color" = v."color",
                "battery_number" = v."battery_number",
                "status" = 'in_stock',
                "updated_at" = NOW()
            FROM UNNEST(
              ${updateIds}::bigint[],
              ${updateBranches}::text[],
              ${updateBrands}::text[],
              ${updateModels}::text[],
              ${updateColors}::text[],
              ${updateBatteries}::text[]
            ) AS v("id", "branch", "brand", "model", "color", "battery_number")
            WHERE inv."id" = v."id"
          `;
        }

        if (toInsert.length > 0) {
          const insertFrames = toInsert.map((r) => r.frame_number);
          const insertBatteries = toInsert.map((r) => r.battery_number || '');
          const insertBranches = toInsert.map((r) => r.branch);
          const insertBrands = toInsert.map((r) => r.brand);
          const insertModels = toInsert.map((r) => r.model);
          const insertColors = toInsert.map((r) => r.color);

          await tx.$executeRaw`
            INSERT INTO "Inventory" ("frame_number", "battery_number", "branch", "brand", "model", "color", "status")
            SELECT v."frame_number", v."battery_number", v."branch", v."brand", v."model", v."color", 'in_stock'
            FROM UNNEST(
              ${insertFrames}::text[],
              ${insertBatteries}::text[],
              ${insertBranches}::text[],
              ${insertBrands}::text[],
              ${insertModels}::text[],
              ${insertColors}::text[]
            ) AS v("frame_number", "battery_number", "branch", "brand", "model", "color")
          `;
        }

        const logBrands = items.map((r) => r.brand);
        const logModels = items.map((r) => r.model);
        const logColors = items.map((r) => r.color);
        const logBranches = items.map((r) => r.branch);
        const logNotes = items.map((r) => `Nhập xe SK: ${r.frame_number} (${r.note || 'Nhập kho Excel'})`);

        await tx.$executeRaw`
          INSERT INTO "InventoryLog" ("type", "brand", "model", "color", "quantity", "to_branch", "note", "created_by")
          SELECT 'import', v."brand", v."model", v."color", 1, v."to_branch", v."note", ${actorName}
          FROM UNNEST(
            ${logBrands}::text[],
            ${logModels}::text[],
            ${logColors}::text[],
            ${logBranches}::text[],
            ${logNotes}::text[]
          ) AS v("brand", "model", "color", "to_branch", "note")
        `;
      },
      { maxWait: 10000, timeout: 30000 }
    );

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

    const itemsToMove = items.filter((item) => item.branch !== toBranch);
    if (itemsToMove.length > 0) {
      const moveIds = itemsToMove.map((item) => Number(item.id));
      const logBrands = itemsToMove.map((item) => item.brand);
      const logModels = itemsToMove.map((item) => item.model);
      const logColors = itemsToMove.map((item) => item.color);
      const logFromBranches = itemsToMove.map((item) => item.branch);
      const logNotes = itemsToMove.map(
        (item) => `Chuyển hàng loạt xe SK: ${item.frame_number} (${note || 'Điều chuyển lô'})`
      );

      await prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`
            UPDATE "Inventory"
            SET "branch" = ${toBranch}, "updated_at" = NOW()
            WHERE "id" = ANY(${moveIds}::bigint[])
          `;

          await tx.$executeRaw`
            INSERT INTO "InventoryLog" ("type", "brand", "model", "color", "quantity", "from_branch", "to_branch", "note", "created_by")
            SELECT 'transfer', v."brand", v."model", v."color", 1, v."from_branch", ${toBranch}, v."note", ${actorName}
            FROM UNNEST(
              ${logBrands}::text[],
              ${logModels}::text[],
              ${logColors}::text[],
              ${logFromBranches}::text[],
              ${logNotes}::text[]
            ) AS v("brand", "model", "color", "from_branch", "note")
          `;
        },
        { maxWait: 10000, timeout: 30000 }
      );
    }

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

    const logBrands = items.map((item) => item.brand);
    const logModels = items.map((item) => item.model);
    const logColors = items.map((item) => item.color);
    const logFromBranches = items.map((item) => item.branch);
    const logNotes = items.map((item) => `Xóa hàng loạt xe SK: ${item.frame_number}`);

    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`
          DELETE FROM "Inventory" WHERE "id" = ANY(${ids}::bigint[])
        `;
        await tx.$executeRaw`
          INSERT INTO "InventoryLog" ("type", "brand", "model", "color", "quantity", "from_branch", "note", "created_by")
          SELECT 'delete', v."brand", v."model", v."color", 1, v."from_branch", v."note", ${actorName}
          FROM UNNEST(
            ${logBrands}::text[],
            ${logModels}::text[],
            ${logColors}::text[],
            ${logFromBranches}::text[],
            ${logNotes}::text[]
          ) AS v("brand", "model", "color", "from_branch", "note")
        `;
      },
      { maxWait: 10000, timeout: 30000 }
    );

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

    const soldIds = matchedToSold.map((m) => Number(m.item.id));
    const logBrands = matchedToSold.map((m) => m.item.brand);
    const logModels = matchedToSold.map((m) => m.item.model);
    const logColors = matchedToSold.map((m) => m.item.color);
    const logFromBranches = matchedToSold.map((m) => m.item.branch);
    const logNotes = matchedToSold.map(
      (m) => `Đồng bộ chính xác bán xe SK: ${m.item.frame_number} cho khách ${m.customerName}`
    );

    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`
          UPDATE "Inventory"
          SET "status" = 'sold', "updated_at" = NOW()
          WHERE "id" = ANY(${soldIds}::bigint[])
        `;
        await tx.$executeRaw`
          INSERT INTO "InventoryLog" ("type", "brand", "model", "color", "quantity", "from_branch", "note", "created_by")
          SELECT 'sale', v."brand", v."model", v."color", 1, v."from_branch", v."note", 'Hệ thống tự động'
          FROM UNNEST(
            ${logBrands}::text[],
            ${logModels}::text[],
            ${logColors}::text[],
            ${logFromBranches}::text[],
            ${logNotes}::text[]
          ) AS v("brand", "model", "color", "from_branch", "note")
        `;
      },
      { maxWait: 10000, timeout: 30000 }
    );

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
