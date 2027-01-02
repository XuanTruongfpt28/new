-- Optional reference SQL for Spare Parts tables (auto-initialized safely by backend on first request)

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
);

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
);

CREATE UNIQUE INDEX IF NOT EXISTS "idx_spare_part_log_customer_id"
  ON "SparePartLog"("customer_id")
  WHERE "customer_id" IS NOT NULL;

ALTER TABLE "SparePart" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SparePartLog" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "SparePart" FROM anon, authenticated;
REVOKE ALL ON TABLE "SparePartLog" FROM anon, authenticated;
