-- Run this script in Supabase SQL Editor to block all anonymous (anon) & unauthenticated browser access.
-- The backend Express server connects via DATABASE_URL (postgres/service role) and enforces JWT + RBAC.

ALTER TABLE IF EXISTS "Account" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "Customer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "Branch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "Inventory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "InventoryLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "ActivityLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "BranchTarget" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "Account" FROM anon, authenticated;
REVOKE ALL ON TABLE "Customer" FROM anon, authenticated;
REVOKE ALL ON TABLE "Branch" FROM anon, authenticated;
REVOKE ALL ON TABLE "Inventory" FROM anon, authenticated;
REVOKE ALL ON TABLE "InventoryLog" FROM anon, authenticated;
REVOKE ALL ON TABLE "ActivityLog" FROM anon, authenticated;
REVOKE ALL ON TABLE "BranchTarget" FROM anon, authenticated;
