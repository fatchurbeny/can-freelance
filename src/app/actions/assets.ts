'use server';

/**
 * Asset Library ringkas: katalog link Canva untuk designer mengambil aset.
 * Tidak terhubung ke task, brief, deck, maupun Notion (dipulihkan 2026-12-03).
 */

import { revalidatePath } from 'next/cache';
import prisma from '@/lib/prisma';
import { getAccess, denyWrite } from '@/lib/access';
import { canManageAllAssets, canManageAsset } from '@/lib/permissions';
import { normalizeCanvaViewUrl, parseCanvaUrl, publicViewUrlError } from '@/lib/canva-url';
import { resolveCanvaShortLink } from '@/lib/canva-link-resolve';
import { canvaProductionUnits } from '@/lib/asset-library';

export interface AssetInput {
  title: string;
  categoryId: string;
  tags: string[];
  /** Kosong = aset bersama (semua production Canva). */
  productionUnitIds: string[];
  editUrl: string | null;
  previewUrl: string;
  coverUrl: string | null;
  pages: number | null;
  notes: string | null;
}

function revalidate() {
  try {
    revalidatePath('/assets');
  } catch {}
}

/** Validasi + normalisasi input form aset. */
async function cleanInput(input: AssetInput) {
  const title = input.title?.trim();
  if (!title) throw new Error('Judul wajib diisi.');
  // canva.link (tombol Copy di Canva) → link desain lengkap
  const previewUrl = normalizeCanvaViewUrl(await resolveCanvaShortLink(input.previewUrl?.trim() ?? '').catch(() => input.previewUrl?.trim() ?? ''));
  const previewError = publicViewUrlError(previewUrl);
  if (previewError) throw new Error(previewError);
  const editUrl = input.editUrl?.trim() ? await resolveCanvaShortLink(input.editUrl.trim()).catch(() => input.editUrl!.trim()) : null;
  if (editUrl && !parseCanvaUrl(editUrl)) throw new Error('Link Edit harus link desain Canva.');
  const category = await prisma.assetCategory.findUnique({ where: { id: input.categoryId } });
  if (!category) throw new Error('Kategori tidak ditemukan.');
  const productionUnitIds = Array.from(new Set(input.productionUnitIds ?? []));
  if (productionUnitIds.length) {
    const canva = await canvaProductionUnits(productionUnitIds);
    if (canva.length !== productionUnitIds.length) throw new Error('Aset Canva hanya bisa dipakai production berplatform Canva.');
  }
  const pages = input.pages == null || Number.isNaN(input.pages) ? null : Math.max(0, Math.round(input.pages));
  const tags = Array.from(new Set((input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean))).slice(0, 20);
  return {
    title,
    categoryId: category.id,
    tags,
    editUrl,
    previewUrl,
    coverUrl: input.coverUrl?.trim() || null,
    pages,
    notes: input.notes?.trim() || null,
    canvaDesignId: parseCanvaUrl(previewUrl)?.designId ?? null,
    productionUnitIds,
  };
}

/** Pesan ramah untuk desain Canva yang sudah dipakai aset lain (unik `canvaDesignId`). */
function saveError(error: any, fallback: string): string {
  if (error?.code === 'P2002') return 'Desain Canva ini sudah ada di Asset Library. Cari aset tersebut lalu edit, jangan ditambah ulang.';
  return error?.message || fallback;
}

/** `asset.manage` dalam cakupan production aset (AD/PM: production sendiri; kosong = aset bersama). */
async function denyAssetScope(...productionUnitIdLists: string[][]) {
  const denied = await denyWrite('asset.manage');
  if (denied) return denied;
  const access = await getAccess();
  if (!access.enabled) return null;
  if (productionUnitIdLists.every((ids) => canManageAsset(access.user, ids))) return null;
  return { success: false as const, error: 'Anda hanya bisa mengelola aset production Anda. Aset bersama hanya untuk Admin.' };
}

/** Aksi seluruh library (kategori): hanya membership global ber-`asset.manage`. */
async function denyAssetGlobal() {
  const denied = await denyWrite('asset.manage');
  if (denied) return denied;
  const access = await getAccess();
  if (!access.enabled || canManageAllAssets(access.user)) return null;
  return { success: false as const, error: 'Hanya Admin yang bisa mengubah kategori aset.' };
}

const assetUnitIds = async (assetId: string) =>
  (await prisma.assetProduction.findMany({ where: { assetId }, select: { productionUnitId: true } })).map((p) => p.productionUnitId);

export async function createAssetAction(input: AssetInput) {
  const denied = await denyAssetScope(Array.from(new Set(input.productionUnitIds ?? [])));
  if (denied) return denied as never;
  try {
    const { productionUnitIds, ...data } = await cleanInput(input);
    const asset = await prisma.asset.create({
      data: { ...data, productions: { create: productionUnitIds.map((productionUnitId) => ({ productionUnitId })) } },
    });
    revalidate();
    return { success: true as const, id: asset.id };
  } catch (error: any) {
    return { success: false as const, error: saveError(error, 'Gagal menyimpan aset.') };
  }
}

export async function updateAssetAction(assetId: string, input: AssetInput) {
  const denied = await denyAssetScope(await assetUnitIds(assetId), Array.from(new Set(input.productionUnitIds ?? [])));
  if (denied) return denied as never;
  try {
    const { productionUnitIds, ...data } = await cleanInput(input);
    await prisma.asset.update({
      where: { id: assetId },
      data: {
        ...data,
        productions: { deleteMany: {}, create: productionUnitIds.map((productionUnitId) => ({ productionUnitId })) },
      },
    });
    revalidate();
    return { success: true as const };
  } catch (error: any) {
    return { success: false as const, error: saveError(error, 'Gagal menyimpan aset.') };
  }
}

/** Arsipkan / pulihkan aset. */
export async function setAssetStatusAction(assetId: string, status: 'active' | 'archived') {
  const denied = await denyAssetScope(await assetUnitIds(assetId));
  if (denied) return denied as never;
  try {
    await prisma.asset.update({ where: { id: assetId }, data: { status } });
    revalidate();
    return { success: true as const };
  } catch (error: any) {
    return { success: false as const, error: error.message || 'Gagal mengubah status aset.' };
  }
}

export async function createAssetCategoryAction(name: string) {
  const denied = await denyAssetGlobal();
  if (denied) return denied as never;
  try {
    const clean = name?.trim();
    if (!clean) throw new Error('Nama kategori wajib diisi.');
    const existing = await prisma.assetCategory.findFirst({ where: { name: { equals: clean, mode: 'insensitive' } } });
    if (existing) {
      if (existing.archived) await prisma.assetCategory.update({ where: { id: existing.id }, data: { archived: false } });
      revalidate();
      return { success: true as const, id: existing.id };
    }
    const last = await prisma.assetCategory.aggregate({ _max: { sortOrder: true } });
    const category = await prisma.assetCategory.create({ data: { name: clean, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
    revalidate();
    return { success: true as const, id: category.id };
  } catch (error: any) {
    return { success: false as const, error: error.message || 'Gagal menambah kategori.' };
  }
}

/** Ubah link pendek canva.link menjadi link desain lengkap (untuk form Tambah/Edit Aset). */
export async function resolveCanvaLinkAction(url: string) {
  const denied = await denyWrite('asset.manage');
  if (denied) return denied as never;
  try {
    const resolved = await resolveCanvaShortLink(url);
    const parsed = parseCanvaUrl(resolved);
    return { success: true as const, url: parsed?.mode === 'view' ? normalizeCanvaViewUrl(resolved) : resolved };
  } catch (error: any) {
    const message = error?.name === 'TimeoutError' ? 'canva.link tidak merespons.' : error.message;
    return { success: false as const, error: message || 'Gagal membuka link canva.link.' };
  }
}

/**
 * Info desain dari oEmbed Canva (judul) untuk mengisi form. Hanya butuh public view link, tanpa login.
 * Thumbnail tidak diunduh di sini: server ditolak proteksi bot Canva, jadi cover default dimuat browser.
 */
export async function fetchCanvaInfoAction(previewUrl: string) {
  const denied = await denyWrite('asset.manage');
  if (denied) return denied as never;
  try {
    const previewError = publicViewUrlError(previewUrl);
    if (previewError) throw new Error(previewError);
    const endpoint = `https://www.canva.com/_oembed?format=json&url=${encodeURIComponent(previewUrl.trim())}`;
    const res = await fetch(endpoint, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CAN-Freelance/1.0)', Accept: 'application/json' },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`Canva menolak permintaan (HTTP ${res.status}).`);
    const data = await res.json();
    return { success: true as const, title: typeof data.title === 'string' ? data.title.trim() : null };
  } catch (error: any) {
    const message = error?.name === 'TimeoutError' ? 'Canva tidak merespons.' : error.message;
    return { success: false as const, error: message || 'Gagal membaca info desain Canva.' };
  }
}
