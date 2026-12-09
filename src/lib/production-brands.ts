/**
 * Brand (tabel `accounts`) per platform: helper bersama wizard Tambah Production (production lokal) dan
 * drawer Edit Production › Brand. Bukan server action (tanpa cek izin); pemanggil wajib mengecek izin.
 */
import prisma from '@/lib/prisma';
import type { Prisma } from '../../generated/prisma';

const BRAND_COLORS = ['#F97316', '#EF4444', '#10B981', '#EC4899', '#8B5CF6', '#3B82F6'];

/** Nama brand dirapikan (trim, spasi tunggal) dan unik tanpa memandang huruf besar/kecil. */
export function normalizeBrandNames(names: string[] | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names ?? []) {
    const name = raw.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

/**
 * Buat brand yang belum ada di platform (cocok nama tanpa huruf besar/kecil). Dipakai wizard dan drawer.
 * notionKey mengikuti pola `createAccountAction` (`custom_account_<ms>_<slug>`), unik per platform.
 */
export async function ensurePlatformBrands(
  platformId: string,
  names: string[],
  tx: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<{ created: string[]; existing: string[] }> {
  const wanted = normalizeBrandNames(names);
  if (!wanted.length) return { created: [], existing: [] };
  const current = await tx.account.findMany({ where: { platformId }, select: { displayName: true } });
  const have = new Set(current.map((a) => a.displayName.trim().toLowerCase()));
  const created: string[] = [];
  const existing: string[] = [];
  for (const [i, name] of wanted.entries()) {
    if (have.has(name.toLowerCase())) { existing.push(name); continue; }
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    await tx.account.create({
      data: {
        platformId,
        notionKey: `custom_account_${Date.now()}${i}_${slug}`,
        displayName: name,
        color: BRAND_COLORS[(current.length + created.length) % BRAND_COLORS.length],
      },
    });
    have.add(name.toLowerCase());
    created.push(name);
  }
  return { created, existing };
}
