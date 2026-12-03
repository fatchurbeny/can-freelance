import prisma from '@/lib/prisma';
import { canvaProductionUnits } from '@/lib/asset-productions';

export { canvaProductionUnits } from '@/lib/asset-productions';

/** Baris aset untuk client (aman diserialisasi). */
export interface AssetRow {
  id: string;
  title: string;
  categoryId: string;
  categoryName: string;
  tags: string[];
  /** Kosong = semua production Canva. */
  productionUnitIds: string[];
  productionNames: string[];
  editUrl: string | null;
  previewUrl: string;
  coverUrl: string | null;
  pages: number | null;
  notes: string | null;
  status: 'active' | 'archived';
  updatedAt: number;
}

export interface AssetCategoryRow {
  id: string;
  name: string;
  sortOrder: number;
}

/**
 * Kategori + aset yang boleh dilihat. Aset tanpa production = semua production Canva.
 * `unitIds` null = semua production (admin); selain itu hanya aset untuk production Canva yang bisa diakses.
 */
export async function loadAssetLibrary(
  unitIds: string[] | null,
  opts: { includeArchived?: boolean } = {},
): Promise<{ categories: AssetCategoryRow[]; assets: AssetRow[] }> {
  let scopeIds: string[] | null = null;
  if (unitIds) scopeIds = (await canvaProductionUnits(unitIds)).map((u) => u.id);
  const visible = scopeIds === null
    ? {}
    : { OR: [{ productions: { none: {} } }, { productions: { some: { productionUnitId: { in: scopeIds } } } }] };
  const [categories, assets] = await Promise.all([
    prisma.assetCategory.findMany({ where: { archived: false }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
    scopeIds !== null && scopeIds.length === 0
      ? Promise.resolve([])
      : prisma.asset.findMany({
          where: { ...(opts.includeArchived ? {} : { status: 'active' }), ...visible },
          include: {
            category: true,
            productions: { include: { productionUnit: { select: { name: true } } } },
          },
          orderBy: { updatedAt: 'desc' },
        }),
  ]);
  return {
    categories: categories.map((c) => ({ id: c.id, name: c.name, sortOrder: c.sortOrder })),
    assets: assets.map((a) => ({
      id: a.id,
      title: a.title,
      categoryId: a.categoryId,
      categoryName: a.category.name,
      tags: a.tags,
      productionUnitIds: a.productions.map((p) => p.productionUnitId),
      productionNames: a.productions.map((p) => p.productionUnit.name),
      editUrl: a.editUrl,
      previewUrl: a.previewUrl,
      coverUrl: a.coverUrl,
      pages: a.pages,
      notes: a.notes,
      status: a.status === 'archived' ? 'archived' : 'active',
      updatedAt: a.updatedAt.getTime(),
    })),
  };
}
