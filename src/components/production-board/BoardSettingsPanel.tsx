'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getBoardSettingsAction, type BoardSettings } from '@/app/actions/production-board';
import StatusList from './StatusList';
import ColumnEditor from './ColumnEditor';

interface Props {
  unitId: string;
  sectionClassName: string;
  /** Nomor bagian di drawer (mis. "6"). */
  number: string;
}

/** Bagian drawer Edit Production: Status & Kolom Kanban. Tersimpan langsung, terpisah dari "Save Production". */
export default function BoardSettingsPanel({ unitId, sectionClassName, number }: Props) {
  const [settings, setSettings] = useState<BoardSettings | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const res = await getBoardSettingsAction(unitId);
    if (!res.success) { setError(res.error); return; }
    setError('');
    setSettings(res.settings);
  }, [unitId]);

  useEffect(() => {
    setSettings(null);
    load();
  }, [load]);

  const local = settings?.source === 'local';

  return (
    <>
      <div className={sectionClassName}>{number} · Status{local ? ' (production lokal)' : ''}</div>
      {!settings ? (
        <div className="px-5 py-4 text-xs text-gray-500 flex items-center gap-2">
          {error ? <span className="text-rose-500">{error}</span> : <><Loader2 className="w-4 h-4 animate-spin" />Memuat status…</>}
        </div>
      ) : (
        <StatusList unitId={unitId} local={local} statuses={settings.statuses} onChanged={load} />
      )}

      <div className={sectionClassName}>{number}b · Kolom Kanban</div>
      {settings && (
        <ColumnEditor
          unitId={unitId}
          local={local}
          statuses={settings.statuses}
          columns={settings.columns}
          usingDefaults={settings.usingDefaults}
          onChanged={load}
        />
      )}
    </>
  );
}
