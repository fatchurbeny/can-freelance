'use client';

import { Check } from 'lucide-react';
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
    </div>
  );
}
