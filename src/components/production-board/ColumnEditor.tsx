'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Check, Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  resetBoardColumnsAction,
  saveBoardColumnsAction,
  type BoardColumnInput,
  type BoardStatusRow,
} from '@/app/actions/production-board';
import { COLUMN_COLORS, colorDot } from '../kanban/kanban-config';
import PortalSelect from '../production-fields/PortalSelect';
import PortalMultiSelect from '../production-fields/PortalMultiSelect';

interface Props {
  unitId: string;
  local: boolean;
  statuses: BoardStatusRow[];
  columns: BoardColumnInput[];
  usingDefaults: boolean;
  onChanged: () => void;
}

const BTN = 'h-8 px-3 border border-[#f0f0f0] dark:border-[#272a34] bg-white dark:bg-[#16181d] text-[11px] font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#20232b] cursor-pointer disabled:opacity-50 flex items-center gap-1.5';
const ICON_BTN = 'size-8 shrink-0 border border-[#f0f0f0] dark:border-[#272a34] bg-white dark:bg-[#16181d] text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white cursor-pointer disabled:opacity-40 flex items-center justify-center';
const INPUT = 'flex-1 min-w-0 h-8 px-3 border border-[#f0f0f0] dark:border-[#272a34] bg-gray-50/50 dark:bg-[#16181d]/50 text-xs font-bold text-gray-900 dark:text-white outline-none focus:ring-1 focus:ring-[#ff5e1f]';

const COLOR_OPTIONS = Object.keys(COLUMN_COLORS).map((c) => ({ value: c, label: c }));

/** Kolom Kanban production: judul, warna, status yang ditampung (status pertama = tujuan drop), urutan. Disimpan sekaligus. */
export default function ColumnEditor({ unitId, local, statuses, columns, usingDefaults, onChanged }: Props) {
  const [draft, setDraft] = useState<BoardColumnInput[]>(columns);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(columns), [columns]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(columns);

  // Opsi status: status production + kunci lama di kolom (varian ejaan Notion yang tidak punya baris status sendiri)
  const statusOptions = useMemo(() => {
    const opts = statuses.map((s) => ({ value: s.notionKey, label: s.displayName }));
    const known = new Set(opts.map((o) => o.value));
    for (const c of draft) for (const k of c.statusKeys) if (!known.has(k)) { known.add(k); opts.push({ value: k, label: k, hint: 'Varian ejaan' } as typeof opts[number]); }
    return opts;
  }, [statuses, draft]);

  const unmapped = statuses.filter((s) => !draft.some((c) => c.statusKeys.includes(s.notionKey)));

  const patch = (i: number, next: Partial<BoardColumnInput>) => setDraft((d) => d.map((c, j) => (j === i ? { ...c, ...next } : c)));
  const move = (from: number, to: number) => setDraft((d) => {
    const next = [...d];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m);
    return next;
  });

  const save = async () => {
    setSaving(true);
    const res = await saveBoardColumnsAction(unitId, draft);
    setSaving(false);
    if (!res.success) { toast.error(res.error); return; }
    toast.success('Kolom Kanban disimpan.');
    onChanged();
  };
  const reset = async () => {
    if (!window.confirm('Kembalikan kolom ke default (Draft … Reject)?')) return;
    setSaving(true);
    const res = await resetBoardColumnsAction(unitId);
    setSaving(false);
    if (!res.success) { toast.error(res.error); return; }
    toast.success('Kolom dikembalikan ke default.');
    onChanged();
  };

  return (
    <div className="font-sans">
      <div className="divide-y divide-[#f0f0f0] dark:divide-[#272a34]">
        {draft.map((col, i) => (
          <div key={`${col.key}-${i}`} className="px-5 py-2.5 text-xs space-y-1.5">
            <div className="flex items-center gap-2">
              <span className={`size-2.5 shrink-0 rounded-full ${colorDot(col.color)}`} />
              <input aria-label="Judul kolom" value={col.title} onChange={(e) => patch(i, { title: e.target.value })} className={INPUT} />
              <button type="button" aria-label="Geser kiri" disabled={i === 0} onClick={() => move(i, i - 1)} className={ICON_BTN}><ArrowUp className="w-3.5 h-3.5" /></button>
              <button type="button" aria-label="Geser kanan" disabled={i === draft.length - 1} onClick={() => move(i, i + 1)} className={ICON_BTN}><ArrowDown className="w-3.5 h-3.5" /></button>
              <button type="button" aria-label={`Hapus kolom ${col.title}`} disabled={draft.length === 1} onClick={() => setDraft((d) => d.filter((_, j) => j !== i))} className={ICON_BTN}><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
            <div className="grid grid-cols-[110px_1fr] border border-[#f0f0f0] dark:border-[#272a34] divide-x divide-[#f0f0f0] dark:divide-[#272a34]">
              <PortalSelect value={col.color} options={COLOR_OPTIONS} onChange={(v) => patch(i, { color: v })} ariaLabel={`Warna kolom ${col.title}`} />
              <PortalMultiSelect
                values={col.statusKeys}
                options={statusOptions}
                onChange={(v) => patch(i, { statusKeys: v })}
                ariaLabel={`Status kolom ${col.title}`}
                emptyLabel="Pilih status…"
              />
            </div>
          </div>
        ))}
      </div>

      {local && unmapped.length > 0 && (
        <p className="flex items-start gap-2 px-5 py-2.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 border-t border-[#f0f0f0] dark:border-[#272a34]">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
          Status tanpa kolom (task-nya tidak tampil di Kanban): {unmapped.map((s) => s.displayName).join(', ')}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 px-5 py-2.5 border-t border-[#f0f0f0] dark:border-[#272a34]">
        <button
          type="button"
          onClick={() => setDraft((d) => [...d, { key: `col-${Date.now().toString(36)}`, title: 'Kolom baru', statusKeys: [], color: 'gray', actions: [] }])}
          className={BTN}
        >
          <Plus className="w-3.5 h-3.5" />Kolom
        </button>
        {!local && !usingDefaults && (
          <button type="button" onClick={reset} disabled={saving} className={BTN}><RotateCcw className="w-3.5 h-3.5" />Default</button>
        )}
        <button type="button" onClick={save} disabled={saving || !dirty} className="ml-auto h-8 px-3 bg-[#ff5e1f] hover:bg-[#ff7038] text-white text-[11px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 flex items-center gap-1.5">
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}Simpan kolom
        </button>
      </div>
      <p className="px-5 pb-3 text-[11px] text-gray-500 dark:text-gray-400">
        Status pertama di kolom = status tujuan saat kartu di-drop ke kolom itu. Satu status hanya boleh di satu kolom.
      </p>
    </div>
  );
}
