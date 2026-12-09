'use client';

import { useEffect, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { listPlatformBrandsAction } from '@/app/actions/production-brand';
import { LOCAL_PRESETS, type LocalPresetKey } from '@/lib/local-status-presets';
import type { ProductionSourceChoice, WizardData } from './types';

interface Props {
  data: WizardData;
  onChange: (patch: Partial<WizardData>) => void;
}

const SOURCES: { value: ProductionSourceChoice; label: string; note: string }[] = [
  { value: 'notion', label: 'Notion', note: 'Task disinkron dengan database Notion production (seperti production lama).' },
  { value: 'local', label: 'Lokal (tanpa Notion)', note: 'Task, status, dan kolom Kanban hanya di portal. Tidak ada sync atau push ke Notion.' },
];

const OPTION = 'flex items-start gap-3 p-3 rounded-none border font-sans text-xs text-left transition-colors cursor-pointer';
const ON = 'border-[#ff5e1f] text-[#262626] dark:text-white';
const OFF = 'border-[#f0f0f0] dark:border-[#272a34] text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-[#16181d]/60';

function Tick({ on }: { on: boolean }) {
  return (
    <span className={`mt-0.5 size-4 shrink-0 border flex items-center justify-center ${on ? 'bg-[#ff5e1f] border-[#ff5e1f] text-white' : 'border-gray-300 dark:border-[#343846]'}`}>
      {on && <Check className="w-3 h-3 stroke-[3]" />}
    </span>
  );
}

/** Wizard langkah Info: sumber data production (Notion atau lokal) + preset status untuk production lokal. */
export default function StepSource({ data, onChange }: Props) {
  return (
    <div className="border border-[#f0f0f0] dark:border-[#272a34] divide-y divide-[#f0f0f0] dark:divide-[#272a34]">
      <div className="p-4 space-y-2">
        <span className="block font-sans text-[11px] font-bold uppercase tracking-wider text-gray-500">Sumber data</span>
        <div className="grid gap-2 md:grid-cols-2">
          {SOURCES.map((s) => (
            <button key={s.value} type="button" onClick={() => onChange({ source: s.value })} className={`${OPTION} ${data.source === s.value ? ON : OFF}`}>
              <Tick on={data.source === s.value} />
              <span>
                <span className="block font-semibold">{s.label}</span>
                <span className="block text-[11px] text-gray-500 dark:text-gray-400">{s.note}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      {data.source === 'local' && (
        <div className="p-4 space-y-2">
          <span className="block font-sans text-[11px] font-bold uppercase tracking-wider text-gray-500">Preset status & kolom</span>
          <div className="grid gap-2">
            {(Object.keys(LOCAL_PRESETS) as LocalPresetKey[]).map((key) => {
              const preset = LOCAL_PRESETS[key];
              const on = data.localPreset === key;
              return (
                <button key={key} type="button" onClick={() => onChange({ localPreset: key })} className={`${OPTION} ${on ? ON : OFF}`}>
                  <Tick on={on} />
                  <span className="min-w-0">
                    <span className="block font-semibold">{preset.label}</span>
                    <span className="block text-[11px] text-gray-500 dark:text-gray-400">{preset.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="font-sans text-[11px] text-gray-500 dark:text-gray-400">
            Status & kolom bisa diubah nanti di Production Hub › Edit › Status & Kolom Kanban.
          </p>
        </div>
      )}

      {data.source === 'local' && <BrandPicker data={data} onChange={onChange} />}
    </div>
  );
}

/**
 * Brand production lokal. Brand milik platform: dropdown Brand di task menampilkan brand platform production.
 * Brand yang sudah ada ditampilkan; nama baru dibuat di platform saat production dibuat.
 */
function BrandPicker({ data, onChange }: Props) {
  const [existing, setExisting] = useState<{ id: string; displayName: string }[] | null>(null);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    let alive = true;
    setExisting(null);
    listPlatformBrandsAction(data.platformId).then((res) => {
      if (alive) setExisting(res.success ? res.brands : []);
    });
    return () => { alive = false; };
  }, [data.platformId]);

  const taken = new Set([...(existing ?? []).map((b) => b.displayName.toLowerCase()), ...data.brandNames.map((n) => n.toLowerCase())]);
  const add = () => {
    const name = draft.replace(/\s+/g, ' ').trim();
    if (!name || taken.has(name.toLowerCase())) { setDraft(''); return; }
    onChange({ brandNames: [...data.brandNames, name] });
    setDraft('');
  };
  const remove = (name: string) => onChange({ brandNames: data.brandNames.filter((n) => n !== name) });

  return (
    <div className="p-4 space-y-2">
      <span className="block font-sans text-[11px] font-bold uppercase tracking-wider text-gray-500">Brand</span>
      <div className="flex flex-wrap gap-1.5 font-sans text-[11px]">
        {existing === null ? (
          <span className="text-gray-400">Memuat brand platform…</span>
        ) : (
          existing.map((b) => (
            <span key={b.id} className="px-2 py-1 border border-[#f0f0f0] dark:border-[#272a34] font-bold uppercase text-gray-500 dark:text-gray-400">{b.displayName}</span>
          ))
        )}
        {data.brandNames.map((name) => (
          <span key={name} className="inline-flex items-center gap-1 px-2 py-1 border border-[#ff5e1f]/40 bg-[#ff5e1f]/10 font-bold uppercase text-[#c2410c] dark:text-[#ff8a5c]">
            {name}
            <button type="button" onClick={() => remove(name)} aria-label={`Hapus brand ${name}`} className="cursor-pointer hover:text-rose-500"><X className="w-3 h-3" /></button>
          </span>
        ))}
        {existing !== null && existing.length === 0 && data.brandNames.length === 0 && (
          <span className="text-amber-600">Platform ini belum punya brand, jadi pilihan Brand di task akan kosong.</span>
        )}
      </div>
      <div className="flex items-stretch border border-[#f0f0f0] dark:border-[#272a34]">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          placeholder="Nama brand baru, mis. Templatejson"
          aria-label="Nama brand baru"
          className="flex-1 min-w-0 h-9 px-3 bg-transparent font-sans text-xs text-[#262626] dark:text-white outline-none"
        />
        <button type="button" onClick={add} disabled={!draft.trim()} className="px-3 border-l border-[#f0f0f0] dark:border-[#272a34] font-sans text-[11px] font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300 cursor-pointer disabled:opacity-40 flex items-center gap-1">
          <Plus className="w-3.5 h-3.5" /> Tambah
        </button>
      </div>
      <p className="font-sans text-[11px] text-gray-500 dark:text-gray-400">
        Brand berlaku untuk platform production ini. Bisa ditambah nanti di Production Hub › Edit › Brand.
      </p>
    </div>
  );
}
