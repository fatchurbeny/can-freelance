'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, Eye, EyeOff, RefreshCw, Save, Send, Trash2 } from 'lucide-react';
import {
  deleteAgentWebhookAction, getAgentWebhookSettingsAction, saveAgentWebhookAction, testAgentWebhookAction,
  type AgentWebhookRow, type AgentWebhookSettings,
} from '@/app/actions/agent-webhook';
import type { DeliveryResult, SigningMode } from '@/lib/agent-webhook';
import {
  BTN, BTN_DANGER, BTN_PRIMARY, DOT, KV_GRID, KV_LABEL, KV_ROW, KV_VALUE, PANEL_HEAD, PANEL_NOTE, PANEL_TITLE,
  SECTION_GAP, TABLE, TD, TH, THEAD_ROW, TROW,
} from './styles';

const EVENT_OPTIONS: { id: string; label: string; note: string }[] = [
  { id: 'task.assigned', label: 'Task di-assign ke designer AI', note: 'Designer task diganti ke designer AI (drawer task / buat task).' },
  { id: 'task.status_changed', label: 'Task pindah status', note: 'Hanya status terpilih di bawah (kosong = semua status).' },
  { id: 'task.comment_added', label: 'Komentar baru', note: 'Komentar user di task milik designer AI.' },
];

const GLOBAL = '__global__';

interface Draft {
  url: string;
  enabled: boolean;
  events: string[];
  triggerStatuses: string[];
  secret: string;
  clearSecret: boolean;
  signingScheme: SigningMode;
}

const SIGNING_OPTIONS: [SigningMode, string][] = [['portal', 'Portal (x-agent-signature)'], ['standard', 'Standard Webhooks']];

const emptyDraft = (): Draft => ({ url: '', enabled: true, events: EVENT_OPTIONS.map((e) => e.id), triggerStatuses: [], secret: '', clearSecret: false, signingScheme: 'portal' });

function Checkbox({ on }: { on: boolean }) {
  return (
    <div className={`w-4 h-4 rounded-[5px] border flex items-center justify-center transition-all shrink-0 ${
      on ? 'bg-black border-black text-white dark:bg-white dark:border-white dark:text-black' : 'border-gray-300 dark:border-[#343846] bg-white dark:bg-[#16181d]'
    }`}>
      {on && <Check className="w-3 h-3 stroke-[3]" />}
    </div>
  );
}

const fmtTime = (ms: number) =>
  `${new Date(ms).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} ${new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`;

/** Tab Agent AI: webhook keluar untuk designer AI (global + per production). docs/knowledge/agent-webhook.md */
export default function AgentWebhookTab() {
  const [data, setData] = useState<AgentWebhookSettings | null>(null);
  const [scope, setScope] = useState<string>(GLOBAL);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [showSecret, setShowSecret] = useState(false);
  const [busy, setBusy] = useState<'save' | 'test' | 'delete' | null>(null);
  /** Hasil "Kirim tes" terakhir untuk scope aktif: status HTTP + body respons penerima. */
  const [testResult, setTestResult] = useState<(DeliveryResult & { at: number }) | null>(null);
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);

  const load = useCallback(async () => {
    try {
      setData(await getAgentWebhookSettingsAction());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat pengaturan agent.');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const rowFor = useCallback(
    (s: string): AgentWebhookRow | undefined => data?.webhooks.find((w) => (s === GLOBAL ? w.productionUnitId === null : w.productionUnitId === s)),
    [data],
  );
  const current = rowFor(scope);

  // Isi editor dari baris tersimpan saat scope/data berganti
  useEffect(() => {
    const row = rowFor(scope);
    setDraft(row
      ? { url: row.url, enabled: row.enabled, events: row.events, triggerStatuses: row.triggerStatuses, secret: '', clearSecret: false, signingScheme: row.signingScheme }
      : emptyDraft());
    setShowSecret(false);
  }, [scope, rowFor]);
  useEffect(() => setTestResult(null), [scope]);

  const scopes = useMemo(
    () => [{ id: GLOBAL, name: 'Global (semua production)', slug: null as string | null }, ...(data?.productions ?? []).map((p) => ({ id: p.id, name: p.name, slug: p.slug }))],
    [data],
  );
  const globalRow = rowFor(GLOBAL);

  // Status pemicu: production lokal → status production itu; production Notion → status global; Global → semua
  const scopeStatuses = useMemo(() => {
    const all = data?.statuses ?? [];
    const unitName = new Map((data?.productions ?? []).map((p) => [p.id, p.name]));
    if (scope === GLOBAL) {
      return all.map((s) => ({ ...s, label: s.productionUnitId ? `${s.displayName} · ${unitName.get(s.productionUnitId) ?? 'lokal'}` : s.displayName }));
    }
    const unit = data?.productions.find((p) => p.id === scope);
    const ownerId = unit?.source === 'local' ? unit.id : null;
    return all.filter((s) => s.productionUnitId === ownerId).map((s) => ({ ...s, label: s.displayName }));
  }, [data, scope]);

  const toggle = (key: 'events' | 'triggerStatuses', value: string) =>
    setDraft((d) => ({ ...d, [key]: d[key].includes(value) ? d[key].filter((v) => v !== value) : [...d[key], value] }));

  const save = async () => {
    setBusy('save');
    try {
      const res = await saveAgentWebhookAction({
        productionUnitId: scope === GLOBAL ? null : scope,
        url: draft.url,
        enabled: draft.enabled,
        events: draft.events,
        triggerStatuses: draft.triggerStatuses,
        secret: draft.clearSecret ? '' : draft.secret.trim() ? draft.secret.trim() : undefined,
        signingScheme: draft.signingScheme,
      });
      if (!res.success) { toast.error(res.error || 'Gagal menyimpan webhook.'); return; }
      toast.success('Webhook disimpan');
      await load();
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    if (!current) return;
    setBusy('test');
    try {
      const res = await testAgentWebhookAction(current.id);
      if (!res.success || !res.result) { toast.error(res.error || 'Gagal mengirim tes.'); return; }
      setTestResult({ ...res.result, at: Date.now() });
      if (res.result.ok) toast.success(`Tes terkirim (HTTP ${res.result.status})`);
      else toast.error(`Tes gagal: ${res.result.error ?? 'tanpa respons'} (${res.result.attempts}x)`);
      await load();
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!current || !window.confirm('Hapus webhook ini? Production tanpa webhook sendiri memakai webhook Global.')) return;
    setBusy('delete');
    try {
      const res = await deleteAgentWebhookAction(current.id);
      if (!res.success) { toast.error(res.error || 'Gagal menghapus webhook.'); return; }
      toast.success('Webhook dihapus');
      await load();
    } finally {
      setBusy(null);
    }
  };

  if (!data) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-xs text-gray-500">
        <RefreshCw className="h-4 w-4 animate-spin text-[#ff5e1f]" /> Memuat pengaturan agent…
      </div>
    );
  }

  const scopeName = scopes.find((s) => s.id === scope)?.name ?? '';

  return (
    <div className="flex flex-col">
      <div className={PANEL_HEAD}>
        <div className="space-y-0.5">
          <span className={PANEL_TITLE}>Designer AI &amp; Webhook</span>
          <p className={PANEL_NOTE}>Portal memanggil webhook bot saat task milik designer AI di-assign, pindah status, atau dikomentari. Bot membalas lewat API agent.</p>
        </div>
      </div>
      <dl className={KV_GRID}>
        <div className={KV_ROW}>
          <dt className={KV_LABEL}>Designer AI</dt>
          <dd className={KV_VALUE}>
            {data.agents.length ? data.agents.map((a) => a.displayName).join(', ') : <span className="font-normal text-rose-600 dark:text-rose-300">Belum ada (jalankan SQL seed)</span>}
          </dd>
        </div>
        <div className={KV_ROW}>
          <dt className={KV_LABEL}>AGENT_API_KEY</dt>
          <dd className={KV_VALUE}>
            <span className="flex items-center gap-2">
              <span aria-hidden className={`${DOT} ${data.apiKeyConfigured ? 'bg-[#00a67d]' : 'bg-rose-500'}`} />
              {data.apiKeyConfigured ? 'Terkonfigurasi' : 'Belum diisi di env server'}
            </span>
          </dd>
        </div>
        <div className={KV_ROW}>
          <dt className={KV_LABEL}>API task</dt>
          <dd className={`${KV_VALUE} truncate font-mono font-normal text-gray-600 dark:text-gray-300`}>{origin}/api/agent/tasks/&lt;taskId&gt;</dd>
        </div>
        <div className={KV_ROW}>
          <dt className={KV_LABEL}>Panduan</dt>
          <dd className={`${KV_VALUE} font-normal text-gray-600 dark:text-gray-300`}>docs/knowledge/agent-webhook.md</dd>
        </div>
      </dl>

      <div className={SECTION_GAP} />
      <div className="overflow-x-auto">
        <table className={`${TABLE} min-w-[640px]`}>
          <thead>
            <tr className={THEAD_ROW}>
              <th className={`${TH} w-[240px]`}>Production</th>
              <th className={`${TH} border-l border-[#f0f0f0] dark:border-[#272a34]`}>Webhook</th>
              <th className={`${TH} w-[200px] border-l border-[#f0f0f0] dark:border-[#272a34]`}>Kiriman terakhir</th>
            </tr>
          </thead>
          <tbody>
            {scopes.map((s) => {
              const row = rowFor(s.id);
              const active = scope === s.id;
              return (
                <tr key={s.id} onClick={() => setScope(s.id)} className={`${TROW} cursor-pointer ${active ? 'bg-gray-50 dark:bg-[#16181d]' : ''}`}>
                  <td className={`${TD} font-bold text-gray-900 dark:text-white`}>
                    <span className="flex items-center gap-2">
                      {active && <span aria-hidden className="h-3.5 w-[2px] bg-[#ff5e1f]" />}
                      {s.name}
                    </span>
                  </td>
                  <td className={`${TD} max-w-0 border-l border-[#f0f0f0] dark:border-[#272a34]`}>
                    {row ? (
                      <span className="flex items-center gap-2">
                        <span aria-hidden className={`${DOT} ${row.enabled ? 'bg-[#00a67d]' : 'bg-gray-400'}`} />
                        <span className="truncate font-mono text-gray-700 dark:text-gray-300">{row.url}</span>
                      </span>
                    ) : (
                      <span className="text-gray-400">{s.id === GLOBAL ? 'Belum diatur' : globalRow ? 'Ikut Global' : 'Belum diatur'}</span>
                    )}
                  </td>
                  <td className={`${TD} border-l border-[#f0f0f0] text-gray-600 dark:border-[#272a34] dark:text-gray-300`}>
                    {row?.lastDeliveryAt ? (
                      <span className={row.lastDeliveryOk ? '' : 'text-rose-600 dark:text-rose-300'} title={row.lastDeliveryError ?? undefined}>
                        {row.lastDeliveryOk ? 'OK' : 'Gagal'} · {fmtTime(row.lastDeliveryAt)}
                      </span>
                    ) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className={SECTION_GAP} />
      <div className={PANEL_HEAD}>
        <div className="space-y-0.5">
          <span className={PANEL_TITLE}>Webhook · {scopeName}</span>
          <p className={PANEL_NOTE}>{scope === GLOBAL ? 'Dipakai semua production yang tidak punya webhook sendiri.' : 'Menimpa webhook Global untuk task production ini.'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {current && (
            <>
              <button type="button" onClick={remove} disabled={!!busy} className={BTN_DANGER}>
                <Trash2 className="h-3.5 w-3.5" />Hapus
              </button>
              <button type="button" onClick={test} disabled={!!busy} className={BTN}>
                {busy === 'test' ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}Kirim tes
              </button>
            </>
          )}
          <button type="button" onClick={save} disabled={!!busy || !draft.url.trim()} className={BTN_PRIMARY}>
            {busy === 'save' ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Simpan
          </button>
        </div>
      </div>
      {testResult && (
        <dl className={KV_GRID} aria-live="polite">
          <div className={KV_ROW}>
            <dt className={KV_LABEL}>Hasil tes</dt>
            <dd className={`${KV_VALUE} ${testResult.ok ? '' : 'text-rose-600 dark:text-rose-300'}`}>
              <span className="flex items-center gap-2">
                <span aria-hidden className={`${DOT} ${testResult.ok ? 'bg-[#00a67d]' : 'bg-rose-500'}`} />
                {testResult.status ? `HTTP ${testResult.status}` : 'Tanpa respons'}
                {!testResult.ok && testResult.error && testResult.error !== `HTTP ${testResult.status}` ? ` · ${testResult.error}` : ''}
                <span className="font-normal text-gray-500 dark:text-gray-400">· {testResult.attempts}x · {fmtTime(testResult.at)}</span>
              </span>
            </dd>
          </div>
          <div className={KV_ROW}>
            <dt className={KV_LABEL}>Tanda tangan</dt>
            <dd className={`${KV_VALUE} font-normal text-gray-600 dark:text-gray-300`}>
              {testResult.signing === 'standard-webhooks'
                ? 'Standard Webhooks + x-agent-signature'
                : testResult.signing === 'portal'
                  ? 'Portal (x-agent-signature)'
                  : 'Tanpa tanda tangan (secret kosong)'}
            </dd>
          </div>
          <div className={KV_ROW}>
            <dt className={KV_LABEL}>Respons penerima</dt>
            <dd className={`${KV_VALUE} font-normal`}>
              {testResult.responseText
                ? <code className="block whitespace-pre-wrap break-all font-mono text-[11px] text-gray-700 dark:text-gray-300">{testResult.responseText}</code>
                : <span className="text-gray-400">(body kosong)</span>}
            </dd>
          </div>
          <div className={KV_ROW}>
            <dt className={KV_LABEL}>Langkah</dt>
            <dd className={`${KV_VALUE} font-normal ${testResult.ok ? 'text-gray-600 dark:text-gray-300' : 'text-rose-600 dark:text-rose-300'}`}>
              {testResult.ok
                ? 'Penerima menerima tes.'
                : testResult.status === 401 || testResult.status === 403
                  ? testResult.signing === 'none'
                    ? 'Penerima menolak panggilan tanpa tanda tangan. Salin webhook key / signing secret dari penerima ke kolom Secret / key, pilih Standard Webhooks bila penerima memakainya (Orca: "standard signature"), Simpan, lalu Kirim tes lagi.'
                    : testResult.signing === 'portal'
                      ? 'Penerima menolak tanda tangan. Bila penerima memakai Standard Webhooks (Orca: "standard signature"), pilih Tanda tangan › Standard Webhooks, Simpan, lalu Kirim tes lagi.'
                      : 'Penerima menolak tanda tangan. Pastikan Secret / key sama persis dengan webhook key di penerima (bukan URL webhook).'
                  : 'Cek URL webhook dan respons penerima.'}
            </dd>
          </div>
        </dl>
      )}
      <div className={KV_GRID}>
        <div className={KV_ROW}>
          <label htmlFor="aw-url" className={KV_LABEL}>URL webhook</label>
          <input
            id="aw-url"
            autoComplete="off"
            value={draft.url}
            onChange={(e) => setDraft((d) => ({ ...d, url: e.target.value }))}
            placeholder="https://bot.example.com/hooks/portal"
            className="min-h-11 w-full min-w-0 flex-1 rounded-none border-0 bg-gray-50/50 px-5 font-mono text-xs text-gray-900 outline-none focus:bg-white focus:ring-1 focus:ring-inset focus:ring-[#ff5e1f] dark:bg-[#16181d]/50 dark:text-white dark:focus:bg-[#16181d]"
          />
        </div>
        <div className={KV_ROW}>
          <span className={KV_LABEL}>Status</span>
          <div className="grid flex-1 grid-cols-2 divide-x divide-[#f0f0f0] dark:divide-[#272a34]">
            {([[true, 'Aktif'], [false, 'Nonaktif']] as const).map(([value, label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={draft.enabled === value}
                onClick={() => setDraft((d) => ({ ...d, enabled: value }))}
                className={`text-xs font-bold uppercase cursor-pointer ${draft.enabled === value ? 'bg-[#ff5e1f] text-white' : 'bg-gray-50/50 text-gray-700 hover:bg-gray-100 dark:bg-[#16181d]/50 dark:text-gray-300 dark:hover:bg-[#16181d]'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className={KV_ROW}>
          <label htmlFor="aw-secret" className={KV_LABEL}>Secret / key</label>
          <div className="relative flex-1">
            <input
              id="aw-secret"
              type={showSecret ? 'text' : 'password'}
              autoComplete="new-password"
              spellCheck={false}
              value={draft.secret}
              disabled={draft.clearSecret}
              onChange={(e) => {
                const secret = e.target.value;
                // whsec_ = format Standard Webhooks → pilih mode itu otomatis
                setDraft((d) => ({ ...d, secret, signingScheme: secret.trim().startsWith('whsec_') ? 'standard' : d.signingScheme }));
              }}
              placeholder={current?.hasSecret ? 'Tersimpan · isi untuk mengganti' : 'Opsional · tempel webhook key / signing secret penerima'}
              className="min-h-11 w-full rounded-none border-0 bg-gray-50/50 pl-5 pr-11 font-mono text-xs text-gray-900 outline-none focus:bg-white focus:ring-1 focus:ring-inset focus:ring-[#ff5e1f] disabled:opacity-50 dark:bg-[#16181d]/50 dark:text-white dark:focus:bg-[#16181d]"
            />
            <button type="button" onClick={() => setShowSecret((v) => !v)} aria-label={showSecret ? 'Sembunyikan secret' : 'Tampilkan secret'} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 cursor-pointer">
              {showSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
        <div className={KV_ROW}>
          <span className={KV_LABEL}>Hapus secret</span>
          <button
            type="button"
            disabled={!current?.hasSecret}
            onClick={() => setDraft((d) => ({ ...d, clearSecret: !d.clearSecret, secret: '' }))}
            className="flex flex-1 items-center gap-2 px-5 text-left text-xs font-semibold text-gray-700 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-300 cursor-pointer"
          >
            <Checkbox on={draft.clearSecret} />
            {current?.hasSecret ? 'Kirim tanpa tanda tangan' : 'Belum ada secret'}
          </button>
        </div>
        <div className={KV_ROW}>
          <span className={KV_LABEL}>Tanda tangan</span>
          <div className="grid flex-1 grid-cols-2 divide-x divide-[#f0f0f0] dark:divide-[#272a34]">
            {SIGNING_OPTIONS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={draft.signingScheme === value}
                onClick={() => setDraft((d) => ({ ...d, signingScheme: value }))}
                className={`min-h-11 px-3 text-xs font-bold cursor-pointer ${draft.signingScheme === value ? 'bg-[#ff5e1f] text-white' : 'bg-gray-50/50 text-gray-700 hover:bg-gray-100 dark:bg-[#16181d]/50 dark:text-gray-300 dark:hover:bg-[#16181d]'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className={KV_ROW}>
          <span className={KV_LABEL}>Keterangan</span>
          <span className={`${KV_VALUE} font-normal text-gray-600 dark:text-gray-300`}>
            {draft.signingScheme === 'standard'
              ? 'Untuk penerima Standard Webhooks (mis. Orca "standard signature"): tempel webhook key penerima, dengan atau tanpa whsec_.'
              : 'Header x-agent-signature (HMAC hex) untuk bot sendiri.'}
          </span>
        </div>
      </div>

      <div className="border-b border-[#f0f0f0] bg-gray-50/60 px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:border-[#272a34] dark:bg-[#16181d]/60 dark:text-gray-400">Event</div>
      <div className={KV_GRID}>
        {EVENT_OPTIONS.map((e) => {
          const on = draft.events.includes(e.id);
          return (
            <button key={e.id} type="button" onClick={() => toggle('events', e.id)} className={`${KV_ROW} items-center gap-3 px-5 py-2.5 text-left cursor-pointer hover:bg-gray-50/80 dark:hover:bg-[#16181d]/60`}>
              <Checkbox on={on} />
              <span className="min-w-0">
                <span className="block font-bold text-gray-900 dark:text-white">{e.label} <span className="font-mono font-normal text-gray-400">{e.id}</span></span>
                <span className="block text-gray-500 dark:text-gray-400">{e.note}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="border-b border-[#f0f0f0] bg-gray-50/60 px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:border-[#272a34] dark:bg-[#16181d]/60 dark:text-gray-400">
        Status pemicu task.status_changed {draft.triggerStatuses.length === 0 && <span className="normal-case tracking-normal font-semibold">· kosong = semua status</span>}
      </div>
      <div className={KV_GRID}>
        {scopeStatuses.map((s) => {
          const on = draft.triggerStatuses.includes(s.notionKey);
          return (
            <button key={s.notionKey} type="button" onClick={() => toggle('triggerStatuses', s.notionKey)} className={`${KV_ROW} items-center gap-3 px-5 py-2.5 text-left cursor-pointer hover:bg-gray-50/80 dark:hover:bg-[#16181d]/60`}>
              <Checkbox on={on} />
              <span className="font-bold text-gray-900 dark:text-white">{s.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
