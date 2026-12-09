'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowRightLeft, Loader2, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  addProductionBrandAction,
  getProductionBrandsAction,
  moveBrandToProductionAction,
  type BrandRow,
  type MovableBrandRow,
} from '@/app/actions/production-brand';

interface Props {
  unitId: string;
  sectionClassName: string;
  /** Nomor bagian di drawer (mis. "5b"). */
  number: string;
}

const BTN = 'h-8 px-3 border border-[#f0f0f0] dark:border-[#272a34] bg-white dark:bg-[#16181d] text-[11px] font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#20232b] cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shrink-0';
const INPUT = 'flex-1 min-w-0 h-8 px-3 border border-[#f0f0f0] dark:border-[#272a34] bg-gray-50/50 dark:bg-[#16181d]/50 text-xs font-bold text-gray-900 dark:text-white outline-none focus:ring-1 focus:ring-[#ff5e1f]';

/**
 * Drawer Edit Production › Brand (production lokal). Brand milik platform production; dropdown Brand di task
 * dan brief Agent API memakai brand ini. Tersimpan langsung, terpisah dari "Save Production".
 */
export default function BrandPanel({ unitId, sectionClassName, number }: Props) {
  const [data, setData] = useState<{ platformName: string; brands: BrandRow[]; movable: MovableBrandRow[] } | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await getProductionBrandsAction(unitId);
    if (!res.success) { setError(res.error); return; }
    setError('');
    setData({ platformName: res.platformName, brands: res.brands, movable: res.movable });
  }, [unitId]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    const res = await addProductionBrandAction(unitId, name);
    setBusy(false);
    if (!res.success) { toast.error(res.error); return; }
    toast.success(`Brand "${name.trim()}" ditambahkan.`);
    setName('');
    load();
  };

  const move = async (brand: MovableBrandRow) => {
    if (!window.confirm(`Pindahkan brand "${brand.displayName}" dari platform ${brand.platformName} ke platform ini?`)) return;
    setBusy(true);
    const res = await moveBrandToProductionAction(unitId, brand.id);
    setBusy(false);
    if (!res.success) { toast.error(res.error); return; }
    toast.success(`Brand "${brand.displayName}" dipindahkan.`);
    load();
  };

  return (
    <>
      <div className={sectionClassName}>{number} · Brand</div>
      {!data ? (
        <div className="px-5 py-4 text-xs text-gray-500 flex items-center gap-2">
          {error ? <span className="text-rose-500">{error}</span> : <><Loader2 className="w-4 h-4 animate-spin" />Memuat brand…</>}
        </div>
      ) : (
        <div className="px-5 py-4 space-y-3 text-xs">
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            Brand platform <strong className="text-gray-700 dark:text-gray-200">{data.platformName}</strong>. Pilihan Brand di task production ini dan brief designer AI memakai daftar ini.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {data.brands.length === 0 && <span className="text-amber-600">Belum ada brand. Tambahkan agar bisa dipilih di task.</span>}
            {data.brands.map((b) => (
              <span key={b.id} className="inline-flex items-center gap-1.5 px-2 py-1 border border-[#f0f0f0] dark:border-[#272a34] text-[11px] font-bold uppercase text-gray-700 dark:text-gray-300">
                <span className="size-2" style={{ backgroundColor: b.color || '#9ca3af' }} />
                {b.displayName}
                <span className="font-semibold normal-case text-gray-400">{b.taskCount} task</span>
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              className={INPUT}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
              placeholder="Nama brand baru"
              aria-label="Nama brand baru"
            />
            <button type="button" onClick={add} disabled={busy || !name.trim()} className={BTN}>
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} Tambah
            </button>
          </div>
          {data.movable.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] text-gray-500 dark:text-gray-400">Brand di platform lain yang belum dipakai task (mis. salah pilih platform saat dibuat):</p>
              {data.movable.map((b) => (
                <div key={b.id} className="flex items-center gap-2">
                  <span className="flex-1 min-w-0 truncate font-bold text-gray-700 dark:text-gray-300">
                    {b.displayName} <span className="font-semibold text-gray-400">· {b.platformName}</span>
                  </span>
                  <button type="button" onClick={() => move(b)} disabled={busy} className={BTN}>
                    <ArrowRightLeft className="w-3.5 h-3.5" /> Pindahkan ke sini
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
