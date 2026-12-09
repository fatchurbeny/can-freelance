/**
 * Jadwal auto-sync cron (`/api/sync/cron`).
 *
 * Crontab VPS memanggil endpoint tepat tiap 15 menit. Dulu jarak dihitung dari `finishedAt`
 * sync terakhir: sync selesai ±10 dtk sesudah tick, jadi tick berikutnya selalu kurang
 * beberapa detik dari interval dan dilewati → interval "15 menit" efektif jadi 30 menit.
 * Kini jarak dihitung dari `startedAt` dan diberi toleransi SCHEDULE_GRACE_MS.
 */

export const SCHEDULE_GRACE_MS = 60 * 1000;

export function syncDueIn(params: {
  now: number;
  intervalMs: number;
  /** Waktu mulai sync terakhir yang sudah selesai (0 bila belum ada). */
  lastStartedAt: number;
  /** `NotionConfig.updatedAt` (0 bila tidak ada). */
  configUpdatedAt: number;
}): number {
  const { now, intervalMs, lastStartedAt, configUpdatedAt } = params;
  // Config baru diubah/diaktifkan: hitung mundur penuh dari waktu perubahan itu
  const configRecent = configUpdatedAt > lastStartedAt || now - configUpdatedAt < intervalMs;
  const reference = configRecent ? configUpdatedAt : Math.max(lastStartedAt, configUpdatedAt);
  const remaining = intervalMs - SCHEDULE_GRACE_MS - (now - reference);
  return Math.max(0, remaining);
}
