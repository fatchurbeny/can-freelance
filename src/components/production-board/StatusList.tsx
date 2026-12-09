'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Loader2, Lock, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  createBoardStatusAction,
  deleteBoardStatusAction,
  reorderBoardStatusesAction,
  updateBoardStatusAction,
  type BoardStatusRow,
  type StatusInput,
} from '@/app/actions/production-board';

interface Props {
  unitId: string;
  local: boolean;
  statuses: BoardStatusRow[];
  onChanged: () => void;
}

const BTN = 'h-8 px-3 border border-[#f0f0f0] dark:border-[#272a34] bg-white dark:bg-[#16181d] text-[11px] font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#20232b] cursor-pointer disabled:opacity-50 flex items-center gap-1.5';
const ICON_BTN = 'size-8 shrink-0 border border-[#f0f0f0] dark:border-[#272a34] bg-white dark:bg-[#16181d] text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white cursor-pointer disabled:opacity-40 flex items-center justify-center';
const INPUT = 'flex-1 min-w-0 h-8 px-3 border border-[#f0f0f0] dark:border-[#272a34] bg-gray-50/50 dark:bg-[#16181d]/50 text-xs font-bold text-gray-900 dark:text-white outline-none focus:ring-1 focus:ring-[#ff5e1f]';

const FLAGS: { key: keyof Omit<StatusInput, 'displayName' | 'statusGroup'>; label: string; hint: string }[] = [
  { key: 'countsAsSubmitted', label: 'Submitted', hint: 'Dihitung sebagai submit di laporan' },
  { key: 'countsAsApproved', label: 'Approved', hint: 'Dihitung approved: masuk payroll & Billing Statement' },
  { key: 'countsAsProfileOnly', label: 'Profile Only', hint: 'Approved khusus profil' },
  { key: 'agentLocked', label: 'Kunci bot', hint: 'Designer AI (Agent API) tidak boleh men-set status ini' },
];

const toInput = (s: BoardStatusRow): StatusInput => ({
  displayName: s.displayName,
  statusGroup: s.statusGroup,
  countsAsSubmitted: s.countsAsSubmitted,
  countsAsApproved: s.countsAsApproved,
  countsAsProfileOnly: s.countsAsProfileOnly,
  agentLocked: s.agentLocked,
});

function StatusRow({ unitId, local, status, index, total, onMove, onChanged }: {
  unitId: string; local: boolean; status: BoardStatusRow; index: number; total: number;
  onMove: (from: number, to: number) => void; onChanged: () => void;
}) {
  const [draft, setDraft] = useState<StatusInput>(toInput(status));
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(toInput(status)), [status]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(toInput(status));

  const save = async (next: StatusInput = draft) => {
    setBusy(true);
    const res = await updateBoardStatusAction(unitId, status.id, next);
    setBusy(false);
    if (!res.success) { toast.error(res.error); setDraft(toInput(status)); return; }
    onChanged();
  };
  const remove = async () => {
    if (!window.confirm(`Hapus status "${status.displayName}"?`)) return;
    setBusy(true);
    const res = await deleteBoardStatusAction(unitId, status.id);
    setBusy(false);
    if (!res.success) { toast.error(res.error); return; }
    toast.success('Status dihapus.');
    onChanged();
  };

  return (
    <div className="px-5 py-2.5 text-xs">
      <div className="flex items-center gap-2 min-h-8">
        {local ? (
          <input aria-label="Nama status" value={draft.displayName} onChange={(e) => setDraft({ ...draft, displayName: e.target.value })} className={INPUT} />
        ) : (
          <span className="flex-1 min-w-0 truncate font-bold text-gray-900 dark:text-white" title={status.notionKey}>{status.displayName}</span>
        )}
        <span className="shrink-0 text-[10px] text-gray-500 dark:text-gray-400">{status.taskCount} task</span>
        {local && (
          <>
            <button type="button" aria-label="Naikkan" disabled={busy || index === 0} onClick={() => onMove(index, index - 1)} className={ICON_BTN}><ArrowUp className="w-3.5 h-3.5" /></button>
            <button type="button" aria-label="Turunkan" disabled={busy || index === total - 1} onClick={() => onMove(index, index + 1)} className={ICON_BTN}><ArrowDown className="w-3.5 h-3.5" /></button>
            <button type="button" aria-label={`Hapus ${status.displayName}`} disabled={busy || status.taskCount > 0} title={status.taskCount > 0 ? 'Masih dipakai task' : undefined} onClick={remove} className={ICON_BTN}><Trash2 className="w-3.5 h-3.5" /></button>
          </>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {FLAGS.map((f) => {
          // Production Notion: flag payroll mengikuti sync Notion (status global); hanya "Kunci bot" yang bisa diubah
          const editable = local || f.key === 'agentLocked';
          return (
            <label key={f.key} title={f.hint} className={`flex items-center gap-1.5 text-[11px] font-semibold ${editable ? 'text-gray-700 dark:text-gray-300 cursor-pointer' : 'text-gray-400 dark:text-gray-500'}`}>
              <input
                type="checkbox"
                className="w-4 h-4 accent-gray-900"
                checked={draft[f.key]}
                disabled={busy || !editable}
                onChange={(e) => {
                  const next = { ...draft, [f.key]: e.target.checked };
                  setDraft(next);
                  if (!local) save(next);
                }}
              />
              {f.key === 'agentLocked' && <Lock className="w-3 h-3" />}{f.label}
            </label>
          );
        })}
        {local && dirty && (
          <button type="button" onClick={() => save()} disabled={busy} className={`${BTN} ml-auto`}>
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}Simpan
          </button>
        )}
      </div>
    </div>
  );
}

/** Daftar status production. Lokal: tambah/ubah/urut/hapus. Notion: status global, hanya "Kunci bot" yang bisa diubah. */
export default function StatusList({ unitId, local, statuses, onChanged }: Props) {
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);

  const add = async () => {
    const name = newName.trim();
    if (!name) return;
    setAdding(true);
    const res = await createBoardStatusAction(unitId, {
      displayName: name, statusGroup: 'in_progress', countsAsSubmitted: true, countsAsApproved: false, countsAsProfileOnly: false, agentLocked: false, withColumn: true,
    });
    setAdding(false);
    if (!res.success) { toast.error(res.error); return; }
    setNewName('');
    toast.success('Status & kolom ditambahkan.');
    onChanged();
  };

  const move = async (from: number, to: number) => {
    const ids = statuses.map((s) => s.id);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    const res = await reorderBoardStatusesAction(unitId, ids);
    if (!res.success) { toast.error(res.error); return; }
    onChanged();
  };

  return (
    <div className="font-sans">
      {!local && (
        <p className="px-5 py-2.5 text-[11px] text-gray-500 dark:text-gray-400">
          Status berasal dari sync Notion dan dipakai semua production Notion. Flag payroll mengikuti Notion; &ldquo;Kunci bot&rdquo; berlaku global.
        </p>
      )}
      <div className="border-t border-[#f0f0f0] dark:border-[#272a34] divide-y divide-[#f0f0f0] dark:divide-[#272a34]">
        {statuses.length === 0 && <p className="px-5 py-4 text-xs text-gray-500 dark:text-gray-400">Belum ada status.</p>}
        {statuses.map((s, i) => (
          <StatusRow key={s.id} unitId={unitId} local={local} status={s} index={i} total={statuses.length} onMove={move} onChanged={onChanged} />
        ))}
      </div>
      {local && (
        <div className="flex items-center gap-2 px-5 py-2.5 border-t border-[#f0f0f0] dark:border-[#272a34]">
          <input
            aria-label="Nama status baru"
            placeholder="Status baru, mis. Revisi"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') add(); }}
            className={INPUT}
          />
          <button type="button" onClick={add} disabled={adding || !newName.trim()} className="h-8 px-3 bg-[#ff5e1f] hover:bg-[#ff7038] text-white text-[11px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 flex items-center gap-1.5">
            {adding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}Tambah
          </button>
        </div>
      )}
      {local && (
        <p className="px-5 pb-3 text-[11px] text-gray-500 dark:text-gray-400">
          Status teratas = status awal task baru. Status baru otomatis mendapat kolom sendiri di ujung kanan.
        </p>
      )}
    </div>
  );
}
