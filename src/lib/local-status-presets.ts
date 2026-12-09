/**
 * Preset status + kolom untuk production lokal baru (tanpa Notion). Data murni: dipakai server (seedLocalPreset)
 * dan UI wizard. Lihat docs/knowledge/local-production.md.
 */

export interface StatusPresetItem {
  name: string;
  statusGroup: 'to_do' | 'in_progress' | 'complete';
  countsAsSubmitted: boolean;
  countsAsApproved: boolean;
  countsAsProfileOnly: boolean;
  agentLocked: boolean;
  color: string;
}

export type LocalPresetKey = 'ai_designer' | 'basic';

/** Alur designer AI (agent-webhook.md). Review AD & Siap Upload dikunci untuk bot; hanya Siap Upload dihitung approved. */
export const LOCAL_PRESETS: Record<LocalPresetKey, { label: string; description: string; statuses: StatusPresetItem[] }> = {
  ai_designer: {
    label: 'Alur designer AI',
    description: 'Brief → Referensi → Review AD - Referensi → Desain → Review AD - Desain → Final Art → Siap Upload',
    statuses: [
      { name: 'Brief', statusGroup: 'to_do', countsAsSubmitted: false, countsAsApproved: false, countsAsProfileOnly: false, agentLocked: false, color: 'gray' },
      { name: 'Referensi', statusGroup: 'in_progress', countsAsSubmitted: true, countsAsApproved: false, countsAsProfileOnly: false, agentLocked: false, color: 'indigo' },
      { name: 'Review AD - Referensi', statusGroup: 'in_progress', countsAsSubmitted: true, countsAsApproved: false, countsAsProfileOnly: false, agentLocked: true, color: 'amber' },
      { name: 'Desain', statusGroup: 'in_progress', countsAsSubmitted: true, countsAsApproved: false, countsAsProfileOnly: false, agentLocked: false, color: 'violet' },
      { name: 'Review AD - Desain', statusGroup: 'in_progress', countsAsSubmitted: true, countsAsApproved: false, countsAsProfileOnly: false, agentLocked: true, color: 'blue' },
      { name: 'Final Art', statusGroup: 'in_progress', countsAsSubmitted: true, countsAsApproved: false, countsAsProfileOnly: false, agentLocked: false, color: 'sky' },
      { name: 'Siap Upload', statusGroup: 'complete', countsAsSubmitted: true, countsAsApproved: true, countsAsProfileOnly: false, agentLocked: true, color: 'emerald' },
    ],
  },
  basic: {
    label: 'Sederhana',
    description: 'Draft → In Progress → In Review → Approved / Reject',
    statuses: [
      { name: 'Draft', statusGroup: 'to_do', countsAsSubmitted: false, countsAsApproved: false, countsAsProfileOnly: false, agentLocked: false, color: 'gray' },
      { name: 'In Progress', statusGroup: 'in_progress', countsAsSubmitted: true, countsAsApproved: false, countsAsProfileOnly: false, agentLocked: false, color: 'indigo' },
      { name: 'In Review', statusGroup: 'in_progress', countsAsSubmitted: true, countsAsApproved: false, countsAsProfileOnly: false, agentLocked: false, color: 'blue' },
      { name: 'Approved', statusGroup: 'complete', countsAsSubmitted: true, countsAsApproved: true, countsAsProfileOnly: false, agentLocked: true, color: 'emerald' },
      { name: 'Reject', statusGroup: 'complete', countsAsSubmitted: false, countsAsApproved: false, countsAsProfileOnly: false, agentLocked: false, color: 'rose' },
    ],
  },
};

export function isLocalPresetKey(value: unknown): value is LocalPresetKey {
  return typeof value === 'string' && value in LOCAL_PRESETS;
}
