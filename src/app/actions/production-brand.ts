'use server';

/**
 * Brand (tabel `accounts`) untuk production lokal: wizard Tambah Production & drawer Edit Production › Brand.
 * Brand milik **platform** production (`accounts.platform_id`), sama seperti production Notion; dropdown Brand
 * di task hanya menampilkan brand platform production itu. Lihat docs/knowledge/local-production.md › Brand.
 * Izin: `production.create` (sama dengan Edit Production).
 */
import { revalidatePath } from 'next/cache';
import prisma from '@/lib/prisma';
import { denyUnless, denyWrite } from '@/lib/access';
import { ensurePlatformBrands, normalizeBrandNames } from '@/lib/production-brands';

type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

export interface BrandRow {
  id: string;
  displayName: string;
  color: string | null;
  taskCount: number;
}

export interface MovableBrandRow {
  id: string;
  displayName: string;
  platformName: string;
}

function errorOf(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

/** Brand yang sudah ada di platform (wizard: ditampilkan sebelum production dibuat). */
export async function listPlatformBrandsAction(platformId: string): Promise<Result<{ brands: { id: string; displayName: string }[] }>> {
  const denied = await denyUnless('production.create');
  if (denied) return denied as never;
  if (!platformId) return { success: true, brands: [] };
  const brands = await prisma.account.findMany({
    where: { platformId },
    select: { id: true, displayName: true },
    orderBy: { displayName: 'asc' },
  });
  return { success: true, brands };
}

/**
 * Drawer Edit Production › Brand: brand platform production + brand di platform lain yang belum dipakai task
 * (bisa dipindahkan ke platform ini, mis. brand yang tidak sengaja dibuat di platform lain).
 */
export async function getProductionBrandsAction(unitId: string): Promise<Result<{ platformName: string; brands: BrandRow[]; movable: MovableBrandRow[] }>> {
  const denied = await denyUnless('production.create');
  if (denied) return denied as never;
  try {
    const unit = await prisma.productionUnit.findUnique({ where: { id: unitId }, include: { platform: true } });
    if (!unit) throw new Error('Production tidak ditemukan.');
    const [brands, others] = await Promise.all([
      prisma.account.findMany({
        where: { platformId: unit.platformId },
        select: { id: true, displayName: true, color: true, _count: { select: { taskAccounts: true } } },
        orderBy: { displayName: 'asc' },
      }),
      prisma.account.findMany({
        where: { platformId: { not: unit.platformId }, canvaBrandId: null, taskAccounts: { none: {} } },
        select: { id: true, displayName: true, platform: { select: { name: true } } },
        orderBy: { displayName: 'asc' },
      }),
    ]);
    const have = new Set(brands.map((b) => b.displayName.trim().toLowerCase()));
    return {
      success: true,
      platformName: unit.platform.name,
      brands: brands.map((b) => ({ id: b.id, displayName: b.displayName, color: b.color, taskCount: b._count.taskAccounts })),
      movable: others
        .filter((o) => !have.has(o.displayName.trim().toLowerCase()))
        .map((o) => ({ id: o.id, displayName: o.displayName, platformName: o.platform.name })),
    };
  } catch (err) {
    return { success: false, error: errorOf(err, 'Gagal memuat brand.') };
  }
}

async function findLocalUnit(unitId: string) {
  const unit = await prisma.productionUnit.findUnique({ where: { id: unitId } });
  if (!unit) throw new Error('Production tidak ditemukan.');
  // Production Notion: brand mengikuti opsi Notion (Account & Team / sync); tidak diubah dari drawer ini.
  if (unit.source !== 'local') throw new Error('Brand production Notion dikelola di Account & Team.');
  return unit;
}

function revalidateBrands() {
  try {
    revalidatePath('/account-team');
    revalidatePath('/billing-statement');
    revalidatePath('/production', 'layout');
  } catch (_) { /* di luar request (skrip/test) */ }
}

/** Tambah brand baru ke platform production lokal. */
export async function addProductionBrandAction(unitId: string, name: string): Promise<Result<{ created: boolean }>> {
  const denied = await denyWrite('production.create');
  if (denied) return denied as never;
  try {
    const unit = await findLocalUnit(unitId);
    const [clean] = normalizeBrandNames([name]);
    if (!clean) throw new Error('Nama brand wajib diisi.');
    const res = await ensurePlatformBrands(unit.platformId, [clean]);
    if (!res.created.length) throw new Error(`Brand "${clean}" sudah ada di platform ini.`);
    revalidateBrands();
    return { success: true, created: true };
  } catch (err) {
    return { success: false, error: errorOf(err, 'Gagal menambah brand.') };
  }
}

/** Pindahkan brand yang belum dipakai task dari platform lain ke platform production lokal ini. */
export async function moveBrandToProductionAction(unitId: string, accountId: string): Promise<Result> {
  const denied = await denyWrite('production.create');
  if (denied) return denied as never;
  try {
    const unit = await findLocalUnit(unitId);
    const account = await prisma.account.findUnique({
      where: { id: accountId },
      include: { _count: { select: { taskAccounts: true } } },
    });
    if (!account) throw new Error('Brand tidak ditemukan.');
    if (account.platformId === unit.platformId) return { success: true };
    if (account._count.taskAccounts > 0) throw new Error(`Brand "${account.displayName}" sudah dipakai task di platform lain.`);
    if (account.canvaBrandId) throw new Error(`Brand "${account.displayName}" terhubung ke Canva Insights; tidak bisa dipindah.`);
    const clash = await prisma.account.findFirst({
      where: { platformId: unit.platformId, displayName: { equals: account.displayName.trim(), mode: 'insensitive' } },
    });
    if (clash) throw new Error(`Brand "${account.displayName}" sudah ada di platform ini.`);
    await prisma.account.update({ where: { id: account.id }, data: { platformId: unit.platformId } });
    revalidateBrands();
    return { success: true };
  } catch (err) {
    return { success: false, error: errorOf(err, 'Gagal memindahkan brand.') };
  }
}
