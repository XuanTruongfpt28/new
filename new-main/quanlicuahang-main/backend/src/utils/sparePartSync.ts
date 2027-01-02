import prisma from '../config/database';
import { isBatteryOnlyOrder } from './inventorySync';

export interface SparePartRow {
  id: number | bigint;
  code: string | null;
  name: string;
  category: string;
  unit: string;
  branch: string;
  retail_price: number;
  wholesale_price: number;
  cost_price: number;
  stock_qty: number;
  min_stock: number;
  note: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

let ensureTablesPromise: Promise<void> | null = null;

/**
 * Ensures SparePart and SparePartLog tables & columns exist with RLS locked down.
 * Cached once per serverless cold start for zero overhead on steady-state requests.
 */
export const ensureSparePartTables = async (): Promise<void> => {
  if (!ensureTablesPromise) {
    ensureTablesPromise = (async () => {
      await prisma.$executeRaw`
        CREATE TABLE IF NOT EXISTS "SparePart" (
          "id" BIGSERIAL PRIMARY KEY,
          "code" TEXT,
          "name" TEXT NOT NULL,
          "category" TEXT NOT NULL DEFAULT 'Khác',
          "unit" TEXT NOT NULL DEFAULT 'Cái',
          "branch" TEXT NOT NULL DEFAULT 'Chợ Mới',
          "retail_price" INTEGER NOT NULL DEFAULT 0,
          "wholesale_price" INTEGER NOT NULL DEFAULT 0,
          "cost_price" INTEGER NOT NULL DEFAULT 0,
          "stock_qty" INTEGER NOT NULL DEFAULT 0,
          "min_stock" INTEGER NOT NULL DEFAULT 5,
          "note" TEXT,
          "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await prisma.$executeRaw`
        CREATE TABLE IF NOT EXISTS "SparePartLog" (
          "id" BIGSERIAL PRIMARY KEY,
          "part_id" BIGINT REFERENCES "SparePart"("id") ON DELETE SET NULL,
          "part_code" TEXT,
          "part_name" TEXT NOT NULL,
          "category" TEXT,
          "unit" TEXT,
          "branch" TEXT NOT NULL,
          "to_branch" TEXT,
          "type" TEXT NOT NULL,
          "quantity" INTEGER NOT NULL,
          "unit_price" INTEGER NOT NULL DEFAULT 0,
          "total_amount" BIGINT NOT NULL DEFAULT 0,
          "customer_id" INTEGER,
          "customer_name" TEXT,
          "customer_phone" TEXT,
          "note" TEXT,
          "created_by" TEXT,
          "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // Safe idempotent column additions for existing tables
      await prisma.$executeRaw`ALTER TABLE "SparePartLog" ADD COLUMN IF NOT EXISTS "to_branch" TEXT`;
      await prisma.$executeRaw`ALTER TABLE "SparePartLog" ADD COLUMN IF NOT EXISTS "customer_id" INTEGER`;

      await prisma.$executeRaw`
        CREATE INDEX IF NOT EXISTS "idx_spare_part_branch" ON "SparePart"("branch")
      `;
      await prisma.$executeRaw`
        CREATE INDEX IF NOT EXISTS "idx_spare_part_log_created_at" ON "SparePartLog"("created_at" DESC)
      `;
      await prisma.$executeRaw`
        CREATE INDEX IF NOT EXISTS "idx_spare_part_log_type" ON "SparePartLog"("type")
      `;
      await prisma.$executeRaw`
        CREATE UNIQUE INDEX IF NOT EXISTS "idx_spare_part_log_customer_id"
        ON "SparePartLog"("customer_id")
        WHERE "customer_id" IS NOT NULL
      `;

      await prisma.$executeRaw`ALTER TABLE "SparePart" ENABLE ROW LEVEL SECURITY`;
      await prisma.$executeRaw`ALTER TABLE "SparePartLog" ENABLE ROW LEVEL SECURITY`;
      try {
        await prisma.$executeRaw`REVOKE ALL ON TABLE "SparePart" FROM anon, authenticated`;
        await prisma.$executeRaw`REVOKE ALL ON TABLE "SparePartLog" FROM anon, authenticated`;
      } catch {
        // Ignore if roles are absent in local PostgreSQL
      }
    })().catch((err) => {
      ensureTablesPromise = null;
      throw err;
    });
  }
  return ensureTablesPromise;
};

export const normalizeBranchName = (rawBranch?: string | null): string => {
  if (!rawBranch) return 'Chợ Mới';
  const str = rawBranch.trim().toLowerCase();

  if (
    str.includes('lấp vò - cn 5') ||
    str.includes('lấp vò 5') ||
    str.includes('lap vo 5') ||
    str.includes('cn 5') ||
    str.includes('cn5')
  ) {
    return 'Lấp Vò 5';
  }
  if (str.includes('lấp vò') || str.includes('lap vo')) return 'Lấp Vò';
  if (str.includes('chợ mới') || str.includes('cho moi')) return 'Chợ Mới';
  if (str.includes('mỹ luông - cn 4') || str.includes('mỹ luông 4') || str.includes('cn 4') || str.includes('cn4')) {
    return 'Mỹ Luông 4';
  }
  if (
    str.includes('mỹ luông - cn 3') ||
    str.includes('mỹ luông 3') ||
    str.includes('cn 3') ||
    str.includes('cn3') ||
    str.includes('mỹ luông') ||
    str.includes('my luong')
  ) {
    return 'Mỹ Luông 3';
  }
  return rawBranch.trim();
};

const stripAccentsLower = (input: string): string =>
  input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();

const getWordAcronym = (input: string): string => {
  const words = stripAccentsLower(input)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  return words.map((w) => w[0]).join('');
};

const extractNumberTokens = (input: string): string[] => {
  return stripAccentsLower(input).match(/\d+/g) || [];
};

const extractAlphaPrefix = (input: string): string => {
  const clean = stripAccentsLower(input).replace(/\d+.*/g, '').replace(/[^a-z]/g, '');
  return clean;
};

/**
 * Extracts explicit quantity or inline notation such as "TN 15 x3", "3 bộ TN 15", "TN 15 SL 3".
 */
export const parseOrderQuantity = (params: {
  quantity?: number | string | null;
  color?: string | null;
  vehicleName?: string | null;
  model?: string | null;
}): number => {
  if (params.quantity !== undefined && params.quantity !== null && params.quantity !== '') {
    const parsed = parseInt(String(params.quantity).replace(/[^0-9]/g, ''), 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 1000) {
      return parsed;
    }
  }

  const combined = `${params.color || ''} ${params.model || ''} ${params.vehicleName || ''}`;
  const afterMultiplier = combined.match(/(?:\bx\s*|sl\s*[:=]?\s*)(\d{1,3})\b/i);
  if (afterMultiplier) {
    const q = parseInt(afterMultiplier[1], 10);
    if (q >= 1 && q <= 1000) return q;
  }

  const unitPrefix = combined.match(/\b(\d{1,3})\s*(?:bộ|bo|cái|cai|bình|binh|cặp|cap)\b/i);
  if (unitPrefix) {
    const q = parseInt(unitPrefix[1], 10);
    if (q >= 1 && q <= 1000) return q;
  }

  return 1;
};

const scorePartCandidate = (part: SparePartRow, rawQuery: string, orderUnitPrice: number): number => {
  const queryClean = stripAccentsLower(rawQuery)
    .replace(/(?:\bx\s*\d+|\bsl\s*[:=]?\s*\d+|\b\d+\s*(?:bo|cai|binh|cap))\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!queryClean) return 0;

  const partCode = stripAccentsLower(part.code || '');
  const partName = stripAccentsLower(part.name);
  const queryAlnum = queryClean.replace(/[^a-z0-9]/g, '');
  const nameAlnum = partName.replace(/[^a-z0-9]/g, '');

  let score = 0;

  // 1. Exact code match (e.g. AQ01)
  if (partCode && (queryClean === partCode || queryAlnum === partCode.replace(/[^a-z0-9]/g, ''))) {
    score += 120;
  } else if (partCode && queryClean.includes(partCode)) {
    score += 80;
  }

  // 2. Exact or substring name match (e.g. "Thien Nang 15" vs "Thien Nang 15AH")
  if (queryAlnum && nameAlnum === queryAlnum) {
    score += 110;
  } else if (queryClean && partName.includes(queryClean)) {
    score += 90;
  } else if (queryAlnum && nameAlnum.includes(queryAlnum)) {
    score += 85;
  } else {
    // 3. Token & acronym match: e.g. "TN 15" -> acronym "tn" + number "15" matches "Thien Nang 15AH"
    const qNums = extractNumberTokens(queryClean);
    const pNums = extractNumberTokens(partName);
    const allNumsMatch = qNums.length > 0 && qNums.every((n) => pNums.some((pn) => pn === n || pn.startsWith(n)));

    const qAlpha = extractAlphaPrefix(queryClean);
    const pAcronym = getWordAcronym(partName.replace(/\d+.*$/g, ''));
    const pFirstWord = stripAccentsLower(partName).split(/\s+/)[0] || '';

    if (allNumsMatch && qAlpha) {
      if (pAcronym === qAlpha || pAcronym.startsWith(qAlpha)) {
        score += 75;
      } else if (pFirstWord.startsWith(qAlpha)) {
        score += 70;
      } else if (qAlpha.length >= 2 && pFirstWord.slice(0, 1) + (pFirstWord.slice(3, 4) || '') === qAlpha) {
        score += 65;
      } else if (
        qAlpha.length >= 2 &&
        partName
          .replace(/[^a-z\s]/g, '')
          .includes(qAlpha)
      ) {
        score += 60;
      }
    }
  }

  // 4. Price match bonus (helps disambiguate & also catches exact price match)
  if (orderUnitPrice > 0) {
    if (orderUnitPrice === Number(part.retail_price) || orderUnitPrice === Number(part.wholesale_price)) {
      score += 25;
    }
  }

  return score;
};

export interface SparePartSyncResult {
  applicable: boolean;
  matched: boolean;
  deducted: boolean;
  alreadySynced?: boolean;
  insufficientStock?: boolean;
  partName?: string;
  branch?: string;
  quantity?: number;
  remainingStock?: number;
  message?: string;
}

/**
 * Matches and deducts spare-part stock for a "Khách mua Acquy" (or explicit sparePartId) customer order
 * strictly from the normalized branch of the sale.
 */
export const tryDeductSparePartByCustomerOrder = async (params: {
  customerId: number;
  fullName: string;
  phone?: string | null;
  branchName?: string | null;
  vehicleName?: string | null;
  brand?: string | null;
  model?: string | null;
  color?: string | null;
  price?: number | null;
  quantity?: number | string | null;
  sparePartId?: number | null;
  staffName?: string | null;
  actorName: string;
}): Promise<SparePartSyncResult> => {
  const isSpareOrder =
    Boolean(params.sparePartId) ||
    isBatteryOnlyOrder({
      vehicleName: params.vehicleName,
      brand: params.brand,
      model: params.model,
    });

  if (!isSpareOrder) {
    return { applicable: false, matched: false, deducted: false };
  }

  await ensureSparePartTables();

  const existingLogs = await prisma.$queryRaw<{ id: number | bigint }[]>`
    SELECT "id" FROM "SparePartLog"
    WHERE "customer_id" = ${params.customerId}
    LIMIT 1
  `;
  if (existingLogs.length > 0) {
    return {
      applicable: true,
      matched: true,
      deducted: false,
      alreadySynced: true,
    };
  }

  const normalizedBranch = normalizeBranchName(params.branchName);
  const qty = parseOrderQuantity({
    quantity: params.quantity,
    color: params.color,
    vehicleName: params.vehicleName,
    model: params.model,
  });

  const totalPrice = Number(params.price) || 0;
  const orderUnitPrice = qty > 0 ? Math.round(totalPrice / qty) : totalPrice;

  const branchParts = await prisma.$queryRaw<SparePartRow[]>`
    SELECT * FROM "SparePart"
    WHERE "branch" = ${normalizedBranch}
    ORDER BY "id" DESC
  `;

  if (branchParts.length === 0) {
    return {
      applicable: true,
      matched: false,
      deducted: false,
      branch: normalizedBranch,
      quantity: qty,
      message: `Kho phụ tùng chi nhánh [${normalizedBranch}] chưa có mặt hàng phù hợp.`,
    };
  }

  let matchedPart: SparePartRow | null = null;

  if (params.sparePartId) {
    matchedPart = branchParts.find((p) => Number(p.id) === Number(params.sparePartId)) || null;
  } else {
    const queryText = [params.color, params.model, params.vehicleName]
      .filter(Boolean)
      .join(' ')
      .replace(/khách mua acquy/gi, '')
      .trim();

    let bestScore = 0;
    for (const part of branchParts) {
      const score = scorePartCandidate(part, queryText, orderUnitPrice);
      if (score > bestScore) {
        bestScore = score;
        matchedPart = part;
      }
    }

    // Fallback: if text didn't match strongly (>= 60), try exact unique price match in that branch
    if (bestScore < 60 && orderUnitPrice > 0) {
      const priceMatches = branchParts.filter(
        (p) => Number(p.retail_price) === orderUnitPrice || Number(p.wholesale_price) === orderUnitPrice
      );
      if (priceMatches.length === 1) {
        matchedPart = priceMatches[0];
      } else if (bestScore < 60) {
        matchedPart = null;
      }
    }
  }

  if (!matchedPart) {
    return {
      applicable: true,
      matched: false,
      deducted: false,
      branch: normalizedBranch,
      quantity: qty,
      message: `Không tìm thấy phụ tùng khớp [${params.color || params.vehicleName || ''}] tại chi nhánh [${normalizedBranch}].`,
    };
  }

  const wholesalePrice = Number(matchedPart.wholesale_price) || 0;
  const retailPrice = Number(matchedPart.retail_price) || 0;
  const isWholesale =
    wholesalePrice > 0 &&
    wholesalePrice !== retailPrice &&
    (orderUnitPrice === wholesalePrice || totalPrice === wholesalePrice * qty);

  const saleType = isWholesale ? 'sale_wholesale' : 'sale_retail';
  const finalUnitPrice = orderUnitPrice > 0 ? orderUnitPrice : isWholesale ? wholesalePrice : retailPrice;
  const finalTotalAmount = totalPrice > 0 ? BigInt(totalPrice) : BigInt(finalUnitPrice) * BigInt(qty);

  const txResult = await prisma.$transaction(async (tx) => {
    const updatedRows = await tx.$queryRaw<SparePartRow[]>`
      UPDATE "SparePart"
      SET "stock_qty" = "stock_qty" - ${qty},
          "updated_at" = NOW()
      WHERE "id" = ${matchedPart!.id} AND "stock_qty" >= ${qty}
      RETURNING *
    `;

    const updated = updatedRows[0];
    if (!updated) {
      return { ok: false as const };
    }

    await tx.$executeRaw`
      INSERT INTO "SparePartLog" ("part_id", "part_code", "part_name", "category", "unit", "branch", "type", "quantity", "unit_price", "total_amount", "customer_id", "customer_name", "customer_phone", "note", "created_by")
      VALUES (
        ${matchedPart!.id},
        ${matchedPart!.code},
        ${matchedPart!.name},
        ${matchedPart!.category},
        ${matchedPart!.unit},
        ${normalizedBranch},
        ${saleType},
        ${qty},
        ${finalUnitPrice},
        ${finalTotalAmount},
        ${params.customerId},
        ${params.fullName},
        ${params.phone || null},
        ${`Tự động trừ từ đơn khách #${params.customerId}${params.color ? ` (${params.color})` : ''}`},
        ${params.staffName || params.actorName}
      )
    `;

    return { ok: true as const, remainingStock: Number(updated.stock_qty) };
  });

  if (!txResult.ok) {
    return {
      applicable: true,
      matched: true,
      deducted: false,
      insufficientStock: true,
      partName: matchedPart.name,
      branch: normalizedBranch,
      quantity: qty,
      remainingStock: Number(matchedPart.stock_qty),
      message: `Tồn kho [${matchedPart.name}] tại [${normalizedBranch}] không đủ để trừ ${qty} ${matchedPart.unit} (còn ${matchedPart.stock_qty}).`,
    };
  }

  return {
    applicable: true,
    matched: true,
    deducted: true,
    partName: matchedPart.name,
    branch: normalizedBranch,
    quantity: qty,
    remainingStock: txResult.remainingStock,
    message: `Đã tự động trừ ${qty} ${matchedPart.unit} [${matchedPart.name}] khỏi kho [${normalizedBranch}] (còn ${txResult.remainingStock}).`,
  };
};
