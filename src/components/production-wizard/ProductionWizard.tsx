'use client';

import { useEffect, useState } from 'react';
import TopBar from '@/components/TopBar';
import { createProductionUnitAction } from '@/app/actions/production-unit';
import WizardStepper from './WizardStepper';
import StepInfo from './StepInfo';
import StepNotion from './StepNotion';
import StepSchema from './StepSchema';
import StepOutput from './StepOutput';
import StepReview from './StepReview';
import { StepProgress, StepSuccess } from './StepResult';
import StepSource from './StepSource';
import { INITIAL_DATA, LOCAL_SKIPPED_STEPS, STEP, isContracted, type PlatformOption, type WizardData } from './types';

const DRAFT_KEY = 'production-wizard-draft';

interface Props {
  platforms: PlatformOption[];
  latestSyncLog: any;
}

export default function ProductionWizard({ platforms, latestSyncLog }: Props) {
  const [step, setStep] = useState<number>(STEP.INFO);
  const [data, setData] = useState<WizardData>(INITIAL_DATA);
  const [hydrated, setHydrated] = useState(false);

  // Draft disimpan di localStorage (per origin) agar tetap ada setelah OAuth Dropbox kembali ke halaman ini
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        // Langkah progress/success tidak pernah dipulihkan; mulai ulang dari langkah awal
        if (saved.data && typeof saved.step === 'number' && saved.step < STEP.PROGRESS) {
          setData({ ...INITIAL_DATA, ...saved.data });
          setStep(saved.step);
        }
      }
    } catch (_) { /* storage tidak tersedia */ }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      if (step >= STEP.PROGRESS) localStorage.removeItem(DRAFT_KEY);
      else localStorage.setItem(DRAFT_KEY, JSON.stringify({ step, data }));
    } catch (_) { /* storage tidak tersedia */ }
  }, [hydrated, step, data]);
  const [notionReady, setNotionReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ name: string; slug: string } | null>(null);

  // Pilih platform berkontrak pertama; draft yang menunjuk platform belum berkontrak ikut dipindahkan
  const firstContractedId = platforms.find(isContracted)?.id ?? '';
  useEffect(() => {
    if (!isContracted(platforms.find((p) => p.id === data.platformId)) && firstContractedId) {
      setData((prev) => ({ ...prev, platformId: firstContractedId }));
    }
  }, [platforms, data.platformId, firstContractedId]);

  const platform = platforms.find((p) => p.id === data.platformId);
  const patch = (next: Partial<WizardData>) => setData((prev) => ({ ...prev, ...next }));

  const canNext =
    step === STEP.INFO ? data.name.trim().length > 0 && isContracted(platform)
    : step === STEP.NOTION ? notionReady
    : true;

  // Production lokal melewati langkah Notion Database & Skema Field
  const skipped = data.source === 'local' ? LOCAL_SKIPPED_STEPS : [];
  const stepBy = (from: number, dir: 1 | -1) => {
    let next = from + dir;
    while (skipped.includes(next)) next += dir;
    return Math.max(STEP.INFO, next);
  };

  async function submit() {
    setStep(STEP.PROGRESS);
    setError(null);
    const res = await createProductionUnitAction({
      name: data.name,
      slug: data.slug,
      platformId: data.platformId,
      source: data.source,
      localPreset: data.localPreset,
      brandNames: data.source === 'local' ? data.brandNames : [],
      notionMode: data.notionMode,
      parentPageId: data.parentPageId,
      databaseId: data.databaseId,
      dropboxRoot: data.dropboxRoot,
    });
    if (!res.success) {
      setError(res.error ?? 'Terjadi kesalahan.');
      return;
    }
    try { localStorage.removeItem(DRAFT_KEY); } catch (_) { /* noop */ }
    setCreated({ name: res.unit.name, slug: res.unit.slug });
    setStep(STEP.SUCCESS);
  }

  const showNav = step <= STEP.REVIEW;

  function resetWizard() {
    try { localStorage.removeItem(DRAFT_KEY); } catch (_) { /* noop */ }
    setData({ ...INITIAL_DATA, platformId: firstContractedId });
    setNotionReady(false);
    setError(null);
    setCreated(null);
    setStep(STEP.INFO);
  }

  return (
    <div className="min-h-screen bg-white dark:bg-[#0d0e12] text-[#262626] dark:text-[#f4f4f5] transition-colors">
      <TopBar badgeLabel="PRODUCTION BARU" />
      <div className="flex min-h-[calc(100vh-56px)] flex-col md:flex-row">
        <main className="flex min-h-0 min-w-0 flex-1 md:ml-56 flex-col gap-5 p-3 sm:p-6 md:p-8 bg-grid-pattern">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <WizardStepper current={step} skipped={skipped} />
            {step <= STEP.REVIEW && (
              <button
                type="button"
                onClick={resetWizard}
                className="h-8 px-3 border border-[#f0f0f0] dark:border-[#272a34] font-sans text-[11px] font-semibold text-gray-500 hover:text-[#ff5e1f] cursor-pointer"
              >
                Mulai dari awal
              </button>
            )}
          </div>

          <div className="max-w-3xl w-full space-y-4">
            {step === STEP.INFO && (
              <>
                <StepInfo data={data} platforms={platforms} onChange={patch} />
                <StepSource data={data} onChange={patch} />
              </>
            )}
            {step === STEP.NOTION && (
              <StepNotion data={data} platformId={data.platformId} onChange={patch} onReadyChange={setNotionReady} />
            )}
            {step === STEP.SCHEMA && <StepSchema />}
            {step === STEP.OUTPUT && <StepOutput data={data} platform={platform} onChange={patch} />}
            {step === STEP.REVIEW && <StepReview data={data} platform={platform} />}
            {step === STEP.PROGRESS && (
              <StepProgress error={error} onRetry={() => setStep(STEP.REVIEW)} />
            )}
            {step === STEP.SUCCESS && created && (
              <StepSuccess name={created.name} slug={created.slug} platformId={data.platformId} onReset={resetWizard} />
            )}

            {showNav && (
              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep((s) => stepBy(s, -1))}
                  disabled={step === STEP.INFO}
                  className="h-11 px-5 border border-[#f0f0f0] dark:border-[#272a34] text-xs font-semibold cursor-pointer disabled:opacity-40"
                >
                  Kembali
                </button>
                {step < STEP.REVIEW ? (
                  <button
                    type="button"
                    onClick={() => setStep((s) => stepBy(s, 1))}
                    disabled={!canNext}
                    className="h-11 px-5 bg-[#ff5e1f] text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    Lanjut
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={submit}
                    className="h-11 px-5 bg-[#ff5e1f] text-white text-xs font-semibold cursor-pointer"
                  >
                    Buat Production
                  </button>
                )}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
