export type NotionMode = 'create' | 'connect';

export interface PlatformOption {
  id: string;
  name: string;
  slug: string;
  outputType: 'canva_link' | 'dropbox_link' | string;
  /** Tarif dasar kontrak; null = belum berkontrak (tidak bisa dipilih di wizard). */
  baseRate?: number | null;
}

/** Production hanya dibuat untuk platform yang sudah berkontrak (Rate Card → Kontrak). */
export const isContracted = (platform: PlatformOption | undefined) => platform?.baseRate != null;

export type ProductionSourceChoice = 'notion' | 'local';

export interface WizardData {
  name: string;
  slug: string;
  platformId: string;
  /** 'local' = tanpa Notion (langkah Notion Database & Skema Field dilewati). */
  source: ProductionSourceChoice;
  /** Preset status/kolom production lokal (local-status-presets.ts). */
  localPreset: string;
  /** Production lokal: brand baru yang dibuat di platform saat production dibuat (dropdown Brand di task). */
  brandNames: string[];
  notionMode: NotionMode;
  parentPageId: string;
  databaseId: string;
  dropboxRoot: string;
}

export const STEP_LABELS = [
  'Info Dasar',
  'Notion Database',
  'Skema Field',
  'Output',
  'Review',
  'Progress',
  'Success',
] as const;

export const STEP = {
  INFO: 0,
  NOTION: 1,
  SCHEMA: 2,
  OUTPUT: 3,
  REVIEW: 4,
  PROGRESS: 5,
  SUCCESS: 6,
} as const;

export const INITIAL_DATA: WizardData = {
  name: '',
  slug: '',
  platformId: '',
  source: 'notion',
  localPreset: 'ai_designer',
  brandNames: [],
  notionMode: 'create',
  parentPageId: '',
  databaseId: '',
  dropboxRoot: '',
};

/** Langkah yang dilewati production lokal. */
export const LOCAL_SKIPPED_STEPS: number[] = [STEP.NOTION, STEP.SCHEMA];

export function slugifyName(text: string): string {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
