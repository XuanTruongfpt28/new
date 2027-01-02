import prisma from '../config/database';

export const cleanFrameStr = (str?: string | null): string => {
  if (!str) return '';
  return str.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().trim();
};

export const isBatteryOnlyOrder = (params: {
  vehicleName?: string | null;
  brand?: string | null;
  model?: string | null;
}): boolean => {
  const fullVName = (params.vehicleName || '').trim().toLowerCase();
  const brand = (params.brand || '').trim().toLowerCase();
  const model = (params.model || '').trim().toLowerCase();
  const combined = `${brand} ${model}`.trim();

  return (
    fullVName.includes('khách mua acquy') ||
    brand.includes('khách mua acquy') ||
    combined.includes('khách mua acquy') ||
    fullVName.includes('khách mua bình') ||
    fullVName.includes('mua acquy')
  );
};

export interface FrameDeductResult {
  skipped: boolean;
  matched: boolean;
  deducted: boolean;
}

/**
 * Checks whether a frame number exists in Inventory (normalized alphanumeric uppercase).
 * If found and not yet sold, marks it 'sold' and writes an InventoryLog entry.
 */
export const tryDeductInventoryByFrame = async (params: {
  frameNumber?: string | null;
  fullName: string;
  branch: string;
  actorName: string;
  vehicleName?: string | null;
  brand?: string | null;
  model?: string | null;
}): Promise<FrameDeductResult> => {
  if (isBatteryOnlyOrder(params)) {
    return { skipped: true, matched: true, deducted: false };
  }

  const cleanFrame = cleanFrameStr(params.frameNumber);
  if (!cleanFrame || cleanFrame.length < 5) {
    return { skipped: false, matched: false, deducted: false };
  }

  const invRows = await prisma.$queryRaw<
    { id: number | bigint; frame_number: string; brand: string; model: string; color: string; status: string }[]
  >`
    SELECT "id", "frame_number", "brand", "model", "color", "status"
    FROM "Inventory"
    WHERE REGEXP_REPLACE(UPPER("frame_number"), '[^A-Z0-9]', '', 'g') = ${cleanFrame}
    LIMIT 1
  `;

  const invItem = invRows[0];
  if (!invItem) {
    return { skipped: false, matched: false, deducted: false };
  }

  if (invItem.status === 'sold') {
    return { skipped: false, matched: true, deducted: false };
  }

  await prisma.$transaction([
    prisma.$executeRaw`
      UPDATE "Inventory"
      SET "status" = 'sold', "updated_at" = NOW()
      WHERE "id" = ${invItem.id}
    `,
    prisma.$executeRaw`
      INSERT INTO "InventoryLog" ("type", "brand", "model", "color", "quantity", "from_branch", "note", "created_by")
      VALUES (
        'sale',
        ${invItem.brand},
        ${invItem.model},
        ${invItem.color},
        1,
        ${params.branch},
        ${`Bán xe số khung: ${invItem.frame_number} cho khách ${params.fullName}`},
        ${params.actorName}
      )
    `,
  ]);

  return { skipped: false, matched: true, deducted: true };
};
