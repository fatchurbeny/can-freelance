-- Production lokal tanpa Notion + kolom Kanban per production (docs/knowledge/local-production.md).
-- Aditif; aman dijalankan ulang. Perilaku production Notion yang sudah ada tidak berubah.
-- Jalankan: npx prisma db execute --file prisma/sql/2026-12-09-local-production.sql
-- (VPS tanpa prisma CLI: psql "$DATABASE_URL" -f <file>)

-- 1. Sumber production: 'notion' (default, semua baris lama) | 'local'
ALTER TABLE "production_units" ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'notion';

-- 2. Status per production (null = status global dari sync Notion) + flag bot + urutan
ALTER TABLE "design_statuses" ADD COLUMN IF NOT EXISTS "production_unit_id" UUID;
ALTER TABLE "design_statuses" ADD COLUMN IF NOT EXISTS "sort_order" INTEGER NOT NULL DEFAULT 0;

-- agent_locked default = counts_as_approved, hanya saat kolom pertama kali dibuat (jalan ulang tidak menimpa editan)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'design_statuses' AND column_name = 'agent_locked'
  ) THEN
    ALTER TABLE "design_statuses" ADD COLUMN "agent_locked" BOOLEAN NOT NULL DEFAULT false;
    UPDATE "design_statuses" SET "agent_locked" = "counts_as_approved";
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "design_statuses_production_unit_id_idx" ON "design_statuses"("production_unit_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'design_statuses_production_unit_id_fkey') THEN
    ALTER TABLE "design_statuses" ADD CONSTRAINT "design_statuses_production_unit_id_fkey"
      FOREIGN KEY ("production_unit_id") REFERENCES "production_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 3. Kolom Kanban per production
CREATE TABLE IF NOT EXISTS "kanban_columns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "production_unit_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status_keys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "color" TEXT NOT NULL DEFAULT 'gray',
    "empty_message" TEXT,
    "actions" JSONB NOT NULL DEFAULT '[]',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "kanban_columns_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "kanban_columns_production_unit_id_key_key" ON "kanban_columns"("production_unit_id", "key");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kanban_columns_production_unit_id_fkey') THEN
    ALTER TABLE "kanban_columns" ADD CONSTRAINT "kanban_columns_production_unit_id_fkey"
      FOREIGN KEY ("production_unit_id") REFERENCES "production_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 4. Seed kolom default (= COLUMNS lama di src/components/kanban/kanban-config.ts) untuk production Notion
--    yang belum punya kolom sama sekali. Production yang sudah diatur tidak disentuh.
INSERT INTO "kanban_columns" ("production_unit_id", "key", "title", "status_keys", "color", "empty_message", "actions", "sort_order")
SELECT u."id", d."key", d."title", d."status_keys", d."color", d."empty_message", d."actions"::jsonb, d."sort_order"
FROM "production_units" u
CROSS JOIN (VALUES
  ('draft', 'Draft', ARRAY['Draft','draft'], 'gray', 'No Draft tasks.', '[]', 0),
  ('notStarted', 'Not Started', ARRAY['Not started','Not Started','not started'], 'indigo-light', 'No Not Started tasks.', '[]', 1),
  ('inProgress', 'In Progress', ARRAY['In progress','In Progress','in progress'], 'indigo', 'No In Progress tasks.', '[]', 2),
  ('qa', 'QA', ARRAY['QA','qa','Q&A','q&a','In QA','in qa','QA Process','Quality Assurance','Testing/QA','QA/Testing'], 'amber', 'No tasks in QA.',
     '[{"label":"Move In Review","target":"In Review","doneLabel":"Moved to In Review"}]', 3),
  ('review', 'In Review', ARRAY['In Review','In review'], 'blue', 'No tasks in review.',
     '[{"label":"Approved","target":"Aproved","doneLabel":"Approved"},{"label":"Profile-Only","target":"Aproved-Profile Only","doneLabel":"Approved (Profile Only)"}]', 4),
  ('approved', 'Approved', ARRAY['Aproved','Approved'], 'emerald', 'No approved tasks.', '[]', 5),
  ('profileOnly', 'Approved - Profile Only', ARRAY['Aproved-Profile Only','Approved-Profile Only'], 'teal', 'No profile-only tasks.', '[]', 6),
  ('reject', 'Reject', ARRAY['Reject','reject'], 'rose', 'No rejected tasks.', '[]', 7)
) AS d("key", "title", "status_keys", "color", "empty_message", "actions", "sort_order")
WHERE u."source" = 'notion'
  AND NOT EXISTS (SELECT 1 FROM "kanban_columns" k WHERE k."production_unit_id" = u."id");
