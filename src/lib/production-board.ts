/**
 * Status & kolom Kanban per production (docs/knowledge/local-production.md).
 *
 * - Production `source = 'notion'`: status global (`design_statuses.production_unit_id IS NULL`, dari sync Notion).
 * - Production `source = 'local'`: status milik production itu sendiri, dikelola di portal; tanpa Notion sama sekali.
 * - Kolom Kanban: tabel `kanban_columns` per production; tanpa baris → kolom default `COLUMNS` (kanban-config.ts).
 */
import { randomUUID } from 'crypto';
import type { Prisma } from '../../generated/prisma';
import prisma from '@/lib/prisma';
import { LOCAL_PAGE_PREFIX } from '@/lib/notion-link';
import { COLUMNS, colorDot, type ColumnConfig } from '@/components/kanban/kanban-config';
import type { CardAction } from '@/components/QACard';
import { LOCAL_PRESETS, type LocalPresetKey } from '@/lib/local-status-presets';

export { LOCAL_PRESETS, isLocalPresetKey, type LocalPresetKey } from '@/lib/local-status-presets';

export type ProductionSource = 'notion' | 'local';


export function isLocalSource(unit: { source?: string | null } | null | undefined): boolean {
  return unit?.source === 'local';
}

export function newLocalTaskPageId(): string {
  return `${LOCAL_PAGE_PREFIX}${randomUUID()}`;
}

/**
 * notionKey status production lokal. Harus unik global (kolom `notion_key` unik), jadi diberi awalan id production.
 * Ditetapkan sekali saat dibuat; ganti nama hanya mengubah `displayName`.
 */
export function localStatusKey(unitId: string, name: string): string {
  return `local:${unitId}:${name.trim()}`;
}

/** Filter Prisma `design_statuses` yang berlaku untuk production ini. */
export function statusScopeWhere(unit: { id: string; source?: string | null } | null | undefined): Prisma.DesignStatusWhereInput {
  return { productionUnitId: unit && isLocalSource(unit) ? unit.id : null };
}

export async function statusScopeForUnitId(unitId: string | null | undefined): Promise<Prisma.DesignStatusWhereInput> {
  if (!unitId) return { productionUnitId: null };
  const unit = await prisma.productionUnit.findUnique({ where: { id: unitId }, select: { id: true, source: true } });
  return statusScopeWhere(unit);
}

/** Status production, urut sortOrder lalu nama. */
export function listUnitStatuses(unit: { id: string; source?: string | null }) {
  return prisma.designStatus.findMany({
    where: statusScopeWhere(unit),
    orderBy: [{ sortOrder: 'asc' }, { displayName: 'asc' }],
  });
}

function parseActions(value: unknown): CardAction[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object')
    .filter((a) => typeof a.label === 'string' && typeof a.target === 'string')
    .map((a) => ({
      label: String(a.label),
      target: String(a.target),
      doneLabel: typeof a.doneLabel === 'string' ? a.doneLabel : String(a.label),
    }));
}

export function columnRowToConfig(row: {
  key: string; title: string; statusKeys: string[]; color: string; emptyMessage: string | null; actions: unknown;
}): ColumnConfig {
  return {
    id: row.key,
    title: row.title,
    statuses: row.statusKeys,
    dot: colorDot(row.color),
    emptyMessage: row.emptyMessage || `No ${row.title} tasks.`,
    actions: parseActions(row.actions),
  };
}

/** Kolom Kanban production (serializable). Fallback = default lama, sehingga production tanpa baris tetap identik. */
export async function getBoardColumns(unitId: string): Promise<ColumnConfig[]> {
  const rows = await prisma.kanbanColumn.findMany({
    where: { productionUnitId: unitId },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
  if (rows.length === 0) return COLUMNS.map(({ color: _c, ...c }) => ({ ...c, actions: c.actions ?? [] }));
  return rows.map(columnRowToConfig);
}

/** Semua notionKey yang dirender sebagai kolom (pengganti BOARD_STATUSES hardcode). */
export function boardStatusKeys(columns: ColumnConfig[]): string[] {
  return [...new Set(columns.flatMap((c) => c.statuses))];
}

/** Kolom default (production Notion baru): salinan COLUMNS. */
export async function seedDefaultColumns(unitId: string, tx: Prisma.TransactionClient | typeof prisma = prisma) {
  const existing = await tx.kanbanColumn.count({ where: { productionUnitId: unitId } });
  if (existing > 0) return;
  await tx.kanbanColumn.createMany({
    data: COLUMNS.map((c, i) => ({
      productionUnitId: unitId,
      key: c.id,
      title: c.title,
      statusKeys: c.statuses,
      color: c.color,
      emptyMessage: c.emptyMessage,
      actions: (c.actions ?? []) as unknown as Prisma.InputJsonValue,
      sortOrder: i,
    })),
  });
}

// ── Preset production lokal (data: local-status-presets.ts) ─────────────────────────────

/** Buat status + satu kolom per status untuk production lokal baru (idempoten: dilewati bila sudah ada status). */
export async function seedLocalPreset(unitId: string, preset: LocalPresetKey, tx: Prisma.TransactionClient | typeof prisma = prisma) {
  const existing = await tx.designStatus.count({ where: { productionUnitId: unitId } });
  if (existing > 0) return;
  const items = LOCAL_PRESETS[preset].statuses;
  for (const [i, s] of items.entries()) {
    const key = localStatusKey(unitId, s.name);
    await tx.designStatus.create({
      data: {
        notionKey: key,
        displayName: s.name,
        statusGroup: s.statusGroup,
        countsAsSubmitted: s.countsAsSubmitted,
        countsAsApproved: s.countsAsApproved,
        countsAsProfileOnly: s.countsAsProfileOnly,
        agentLocked: s.agentLocked,
        productionUnitId: unitId,
        sortOrder: i,
      },
    });
    await tx.kanbanColumn.create({
      data: {
        productionUnitId: unitId,
        key: `col-${i + 1}`,
        title: s.name,
        statusKeys: [key],
        color: s.color,
        sortOrder: i,
      },
    });
  }
}
