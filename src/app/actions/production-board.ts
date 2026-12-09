'use server';

/**
 * Pengaturan status & kolom Kanban per production (drawer Edit Production › Status & Kolom Kanban).
 * Izin: `production.create` (sama dengan Edit Production). Lihat docs/knowledge/local-production.md.
 */
import { revalidatePath } from 'next/cache';
import prisma from '@/lib/prisma';
import type { Prisma } from '../../../generated/prisma';
import { denyUnless, denyWrite } from '@/lib/access';
import { COLUMNS, COLUMN_COLORS } from '@/components/kanban/kanban-config';
import { isLocalSource, listUnitStatuses, localStatusKey } from '@/lib/production-board';

type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

export interface BoardStatusRow {
  id: string;
  notionKey: string;
  displayName: string;
  statusGroup: string | null;
  countsAsSubmitted: boolean;
  countsAsApproved: boolean;
  countsAsProfileOnly: boolean;
  agentLocked: boolean;
  sortOrder: number;
  taskCount: number;
}

export interface BoardColumnInput {
  key: string;
  title: string;
  statusKeys: string[];
  color: string;
  emptyMessage?: string | null;
  /** Tombol cepat kartu; dipertahankan apa adanya dari kolom lama (tidak diedit di UI). */
  actions?: unknown;
}

export interface BoardSettings {
  source: 'notion' | 'local';
  statuses: BoardStatusRow[];
  columns: BoardColumnInput[];
  /** true = production belum punya baris kanban_columns (tampil kolom default). */
  usingDefaults: boolean;
}

const STATUS_GROUPS = ['to_do', 'in_progress', 'complete'];

function revalidateBoard() {
  try {
    revalidatePath('/production', 'layout');
  } catch {
    // di luar request
  }
}

async function findUnit(unitId: string) {
  const unit = await prisma.productionUnit.findUnique({ where: { id: unitId }, select: { id: true, source: true } });
  if (!unit) throw new Error('Production tidak ditemukan.');
  return unit;
}

function errorOf(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

export async function getBoardSettingsAction(unitId: string): Promise<Result<{ settings: BoardSettings }>> {
  const denied = await denyUnless('production.create');
  if (denied) return denied as never;
  try {
    const unit = await findUnit(unitId);
    const [statuses, rows] = await Promise.all([
      listUnitStatuses(unit),
      prisma.kanbanColumn.findMany({ where: { productionUnitId: unit.id }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
    ]);
    // Jumlah task per status di production ini (untuk mencegah hapus status yang dipakai)
    const counts = await prisma.task.groupBy({
      by: ['designStatusId'],
      where: { productionUnitId: unit.id, designStatusId: { in: statuses.map((s) => s.id) } },
      _count: { _all: true },
    });
    const countOf = new Map(counts.map((c) => [c.designStatusId, c._count._all]));
    const columns: BoardColumnInput[] = rows.length
      ? rows.map((r) => ({ key: r.key, title: r.title, statusKeys: r.statusKeys, color: r.color, emptyMessage: r.emptyMessage, actions: r.actions }))
      : COLUMNS.map((c) => ({ key: c.id, title: c.title, statusKeys: c.statuses, color: c.color, emptyMessage: c.emptyMessage, actions: c.actions ?? [] }));
    return {
      success: true,
      settings: JSON.parse(JSON.stringify({
        source: isLocalSource(unit) ? 'local' : 'notion',
        statuses: statuses.map((s) => ({
          id: s.id,
          notionKey: s.notionKey,
          displayName: s.displayName,
          statusGroup: s.statusGroup,
          countsAsSubmitted: s.countsAsSubmitted,
          countsAsApproved: s.countsAsApproved,
          countsAsProfileOnly: s.countsAsProfileOnly,
          agentLocked: s.agentLocked,
          sortOrder: s.sortOrder,
          taskCount: countOf.get(s.id) ?? 0,
        })),
        columns,
        usingDefaults: rows.length === 0,
      })),
    };
  } catch (err) {
    return { success: false, error: errorOf(err, 'Gagal memuat status & kolom.') };
  }
}

export interface StatusInput {
  displayName: string;
  statusGroup?: string | null;
  countsAsSubmitted: boolean;
  countsAsApproved: boolean;
  countsAsProfileOnly: boolean;
  agentLocked: boolean;
}

function cleanStatus(input: StatusInput) {
  const displayName = input.displayName?.trim() ?? '';
  if (!displayName) throw new Error('Nama status wajib diisi.');
  if (displayName.length > 60) throw new Error('Nama status maksimal 60 karakter.');
  if (input.countsAsApproved && input.countsAsProfileOnly) throw new Error('Pilih salah satu: Approved atau Profile Only.');
  const statusGroup = input.statusGroup && STATUS_GROUPS.includes(input.statusGroup) ? input.statusGroup : 'in_progress';
  return {
    displayName,
    statusGroup,
    countsAsSubmitted: !!input.countsAsSubmitted,
    countsAsApproved: !!input.countsAsApproved,
    countsAsProfileOnly: !!input.countsAsProfileOnly,
    agentLocked: !!input.agentLocked,
  };
}

/** Tambah status (hanya production lokal). Juga membuat kolom baru di ujung kanan bila `withColumn`. */
export async function createBoardStatusAction(unitId: string, input: StatusInput & { withColumn?: boolean }): Promise<Result> {
  const denied = await denyWrite('production.create');
  if (denied) return denied as never;
  try {
    const unit = await findUnit(unitId);
    if (!isLocalSource(unit)) throw new Error('Status production Notion berasal dari sync Notion.');
    const data = cleanStatus(input);
    const dup = await prisma.designStatus.findFirst({
      where: { productionUnitId: unit.id, displayName: { equals: data.displayName, mode: 'insensitive' } },
      select: { id: true },
    });
    if (dup) throw new Error(`Status "${data.displayName}" sudah ada.`);
    const notionKey = localStatusKey(unit.id, data.displayName);
    if (await prisma.designStatus.findUnique({ where: { notionKey }, select: { id: true } })) {
      throw new Error(`Kunci status "${data.displayName}" pernah dipakai. Gunakan nama lain.`);
    }

    await prisma.$transaction(async (tx) => {
      const last = await tx.designStatus.aggregate({ where: { productionUnitId: unit.id }, _max: { sortOrder: true } });
      await tx.designStatus.create({
        data: { ...data, notionKey, productionUnitId: unit.id, sortOrder: (last._max.sortOrder ?? -1) + 1 },
      });
      if (input.withColumn) {
        const lastCol = await tx.kanbanColumn.aggregate({ where: { productionUnitId: unit.id }, _max: { sortOrder: true } });
        await tx.kanbanColumn.create({
          data: {
            productionUnitId: unit.id,
            key: `col-${Date.now().toString(36)}`,
            title: data.displayName,
            statusKeys: [notionKey],
            color: 'gray',
            sortOrder: (lastCol._max.sortOrder ?? -1) + 1,
          },
        });
      }
    });
    revalidateBoard();
    return { success: true };
  } catch (err) {
    return { success: false, error: errorOf(err, 'Gagal menambah status.') };
  }
}

/**
 * Ubah status. Production lokal: semua field (nama tampilan, grup, flag payroll, agentLocked).
 * Production Notion (status global, dipakai semua production Notion): hanya `agentLocked`; flag payroll tetap dari sync.
 */
export async function updateBoardStatusAction(unitId: string, statusId: string, input: StatusInput): Promise<Result> {
  const denied = await denyWrite('production.create');
  if (denied) return denied as never;
  try {
    const unit = await findUnit(unitId);
    const status = await prisma.designStatus.findUnique({ where: { id: statusId } });
    const local = isLocalSource(unit);
    if (!status || (status.productionUnitId ?? null) !== (local ? unit.id : null)) throw new Error('Status tidak ditemukan di production ini.');

    if (!local) {
      await prisma.designStatus.update({ where: { id: status.id }, data: { agentLocked: !!input.agentLocked } });
    } else {
      const data = cleanStatus(input);
      const dup = await prisma.designStatus.findFirst({
        where: { productionUnitId: unit.id, id: { not: status.id }, displayName: { equals: data.displayName, mode: 'insensitive' } },
        select: { id: true },
      });
      if (dup) throw new Error(`Status "${data.displayName}" sudah ada.`);
      // notionKey tidak diubah (dipakai kolom & trigger webhook); ganti nama hanya displayName
      await prisma.designStatus.update({ where: { id: status.id }, data });
    }
    revalidateBoard();
    return { success: true };
  } catch (err) {
    return { success: false, error: errorOf(err, 'Gagal menyimpan status.') };
  }
}

/** Hapus status production lokal. Ditolak bila masih dipakai task; kunci status ikut dibuang dari kolom. */
export async function deleteBoardStatusAction(unitId: string, statusId: string): Promise<Result> {
  const denied = await denyWrite('production.create');
  if (denied) return denied as never;
  try {
    const unit = await findUnit(unitId);
    if (!isLocalSource(unit)) throw new Error('Status production Notion tidak bisa dihapus dari sini.');
    const status = await prisma.designStatus.findUnique({ where: { id: statusId } });
    if (!status || status.productionUnitId !== unit.id) throw new Error('Status tidak ditemukan di production ini.');
    const used = await prisma.task.count({ where: { designStatusId: status.id } });
    if (used > 0) throw new Error(`Status masih dipakai ${used} task. Pindahkan task dulu.`);

    await prisma.$transaction(async (tx) => {
      const cols = await tx.kanbanColumn.findMany({ where: { productionUnitId: unit.id, statusKeys: { has: status.notionKey } } });
      for (const c of cols) {
        await tx.kanbanColumn.update({ where: { id: c.id }, data: { statusKeys: c.statusKeys.filter((k) => k !== status.notionKey) } });
      }
      await tx.designStatus.delete({ where: { id: status.id } });
    });
    revalidateBoard();
    return { success: true };
  } catch (err) {
    return { success: false, error: errorOf(err, 'Gagal menghapus status.') };
  }
}

/** Urutan status production lokal (urutan dropdown, status pertama = default task baru). */
export async function reorderBoardStatusesAction(unitId: string, orderedIds: string[]): Promise<Result> {
  const denied = await denyWrite('production.create');
  if (denied) return denied as never;
  try {
    const unit = await findUnit(unitId);
    if (!isLocalSource(unit)) throw new Error('Urutan status production Notion mengikuti Notion.');
    const owned = await prisma.designStatus.findMany({ where: { productionUnitId: unit.id }, select: { id: true } });
    const ownedIds = new Set(owned.map((s) => s.id));
    const ids = orderedIds.filter((id) => ownedIds.has(id));
    await prisma.$transaction(ids.map((id, i) => prisma.designStatus.update({ where: { id }, data: { sortOrder: i } })));
    revalidateBoard();
    return { success: true };
  } catch (err) {
    return { success: false, error: errorOf(err, 'Gagal mengubah urutan.') };
  }
}

function cleanActions(value: unknown): Prisma.InputJsonValue {
  if (!Array.isArray(value)) return [];
  return value
    .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object' && typeof a.label === 'string' && typeof a.target === 'string')
    .map((a) => ({ label: String(a.label), target: String(a.target), doneLabel: typeof a.doneLabel === 'string' ? a.doneLabel : String(a.label) }));
}

/**
 * Simpan seluruh kolom production (urutan = urutan array). Production lokal: status kolom harus status production itu.
 * Production Notion: kunci status bebas (varian ejaan Notion dipertahankan), minimal satu per kolom.
 */
export async function saveBoardColumnsAction(unitId: string, columns: BoardColumnInput[]): Promise<Result> {
  const denied = await denyWrite('production.create');
  if (denied) return denied as never;
  try {
    const unit = await findUnit(unitId);
    if (!Array.isArray(columns) || columns.length === 0) throw new Error('Minimal satu kolom.');
    if (columns.length > 30) throw new Error('Maksimal 30 kolom.');
    const local = isLocalSource(unit);
    const validKeys = local
      ? new Set((await prisma.designStatus.findMany({ where: { productionUnitId: unit.id }, select: { notionKey: true } })).map((s) => s.notionKey))
      : null;

    const seenKeys = new Set<string>();
    const seenStatus = new Map<string, string>();
    const rows = columns.map((c, i) => {
      const title = c.title?.trim() ?? '';
      if (!title) throw new Error(`Kolom ke-${i + 1}: judul wajib diisi.`);
      if (title.length > 60) throw new Error(`Kolom "${title}": judul maksimal 60 karakter.`);
      let key = (c.key?.trim() || `col-${i + 1}`).slice(0, 40);
      while (seenKeys.has(key)) key = `${key}-${i + 1}`;
      seenKeys.add(key);
      const statusKeys = Array.from(new Set((c.statusKeys ?? []).map((k) => String(k).trim()).filter(Boolean)));
      if (statusKeys.length === 0) throw new Error(`Kolom "${title}": pilih minimal satu status.`);
      for (const k of statusKeys) {
        if (validKeys && !validKeys.has(k)) throw new Error(`Kolom "${title}": status tidak dikenal.`);
        // Satu status hanya boleh di satu kolom (kartu tidak boleh muncul dua kali)
        const other = seenStatus.get(k);
        if (other) throw new Error(`Status dipakai dua kolom: "${other}" dan "${title}".`);
        seenStatus.set(k, title);
      }
      return {
        productionUnitId: unit.id,
        key,
        title,
        statusKeys,
        color: COLUMN_COLORS[c.color] ? c.color : 'gray',
        emptyMessage: c.emptyMessage?.trim() || null,
        actions: cleanActions(c.actions),
        sortOrder: i,
      };
    });

    await prisma.$transaction([
      prisma.kanbanColumn.deleteMany({ where: { productionUnitId: unit.id } }),
      prisma.kanbanColumn.createMany({ data: rows }),
    ]);
    revalidateBoard();
    return { success: true };
  } catch (err) {
    return { success: false, error: errorOf(err, 'Gagal menyimpan kolom.') };
  }
}

/** Production Notion: kembalikan ke kolom default (hapus baris → fallback COLUMNS). */
export async function resetBoardColumnsAction(unitId: string): Promise<Result> {
  const denied = await denyWrite('production.create');
  if (denied) return denied as never;
  try {
    const unit = await findUnit(unitId);
    if (isLocalSource(unit)) throw new Error('Production lokal tidak punya kolom default.');
    await prisma.kanbanColumn.deleteMany({ where: { productionUnitId: unit.id } });
    revalidateBoard();
    return { success: true };
  } catch (err) {
    return { success: false, error: errorOf(err, 'Gagal mereset kolom.') };
  }
}
