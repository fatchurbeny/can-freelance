/**
 * Isi ulang Asset Library ringkas dari ekspor sebelum fitur dihapus (backups/asset-export-20261114.json).
 * Hanya kategori + aset (link Canva); pemakaian di task (task_assets) dan data Notion tidak dibawa.
 * Aman diulang: baris dengan id atau canva_design_id yang sudah ada dilewati.
 *
 * Run: npx tsx scripts/import-asset-export.ts [path-json]
 * Tabel harus sudah ada: npx prisma db execute --file scripts/sql/asset-library-lite.sql
 */

import { readFileSync } from 'node:fs';
import prisma from '../src/lib/prisma';

interface ExportCategory { id: string; name: string; sort_order: number; archived: boolean; created_at: string }
interface ExportAsset {
  id: string;
  title: string;
  category_id: string;
  tags: string[] | null;
  edit_url: string | null;
  preview_url: string;
  cover_url: string | null;
  pages: number | null;
  notes: string | null;
  status: string;
  canva_design_id: string | null;
  created_at: string;
  updated_at: string;
}

async function main() {
  const file = process.argv[2] ?? 'backups/asset-export-20261114.json';
  const data = JSON.parse(readFileSync(file, 'utf8')) as { asset_categories: ExportCategory[]; assets: ExportAsset[] };

  const categories = await prisma.assetCategory.createMany({
    data: data.asset_categories.map((c) => ({
      id: c.id,
      name: c.name,
      sortOrder: c.sort_order,
      archived: c.archived,
      createdAt: new Date(c.created_at),
    })),
    skipDuplicates: true,
  });

  const assets = await prisma.asset.createMany({
    data: data.assets.map((a) => ({
      id: a.id,
      title: a.title,
      categoryId: a.category_id,
      tags: a.tags ?? [],
      editUrl: a.edit_url,
      previewUrl: a.preview_url,
      coverUrl: a.cover_url,
      pages: a.pages,
      notes: a.notes,
      status: a.status === 'archived' ? 'archived' : 'active',
      canvaDesignId: a.canva_design_id,
      createdAt: new Date(a.created_at),
      updatedAt: new Date(a.updated_at),
    })),
    skipDuplicates: true,
  });

  console.log(`Kategori: ${categories.count} baru dari ${data.asset_categories.length}`);
  console.log(`Aset: ${assets.count} baru dari ${data.assets.length}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
