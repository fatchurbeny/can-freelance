-- Designer AI + webhook agent (docs/knowledge/agent-webhook.md). Aditif; aman dijalankan ulang.
-- Jalankan: npx prisma db execute --file prisma/sql/2026-12-09-agent-designer-webhook.sql
-- (VPS tanpa prisma CLI: psql "$DATABASE_URL" -f <file>)

ALTER TABLE "designers" ADD COLUMN IF NOT EXISTS "is_agent" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "task_comments" ADD COLUMN IF NOT EXISTS "author_name" TEXT;
ALTER TABLE "task_comments" ADD COLUMN IF NOT EXISTS "author_is_agent" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "agent_webhooks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "production_unit_id" UUID,
    "url" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "events" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "trigger_statuses" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "encrypted_secret" TEXT,
    "secret_iv" TEXT,
    "last_delivery_at" TIMESTAMPTZ(6),
    "last_delivery_ok" BOOLEAN,
    "last_delivery_error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_webhooks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "agent_webhooks_production_unit_id_key" ON "agent_webhooks"("production_unit_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_webhooks_production_unit_id_fkey') THEN
    ALTER TABLE "agent_webhooks" ADD CONSTRAINT "agent_webhooks_production_unit_id_fkey"
      FOREIGN KEY ("production_unit_id") REFERENCES "production_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Seed designer AI. notion_key unik; nama = opsi select Designer di Notion saat task di-assign.
INSERT INTO "designers" ("notion_key", "display_name", "status", "role", "contract_type", "is_agent", "avatar_color")
VALUES ('agent:dsgn-element', 'Dsgn-Element (AI)', 'Active', 'AI Designer', 'AI Agent', true, '#615FFF')
ON CONFLICT ("notion_key") DO UPDATE SET "is_agent" = true;
