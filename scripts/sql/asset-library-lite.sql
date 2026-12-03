-- Asset Library ringkas (2026-12-03): tabel aditif, aman dijalankan sekali. Lokal & VPS: npx prisma db execute --file scripts/sql/asset-library-lite.sql
-- CreateTable
CREATE TABLE "asset_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" TEXT NOT NULL,
    "category_id" UUID NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "edit_url" TEXT,
    "preview_url" TEXT NOT NULL,
    "cover_url" TEXT,
    "pages" INTEGER,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "canva_design_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_productions" (
    "asset_id" UUID NOT NULL,
    "production_unit_id" UUID NOT NULL,

    CONSTRAINT "asset_productions_pkey" PRIMARY KEY ("asset_id","production_unit_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "asset_categories_name_key" ON "asset_categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "assets_canva_design_id_key" ON "assets"("canva_design_id");

-- CreateIndex
CREATE INDEX "assets_category_id_idx" ON "assets"("category_id");

-- CreateIndex
CREATE INDEX "assets_preview_url_idx" ON "assets"("preview_url");

-- CreateIndex
CREATE INDEX "asset_productions_production_unit_id_idx" ON "asset_productions"("production_unit_id");

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_productions" ADD CONSTRAINT "asset_productions_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_productions" ADD CONSTRAINT "asset_productions_production_unit_id_fkey" FOREIGN KEY ("production_unit_id") REFERENCES "production_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

