/**
 * Task Dropbox mana yang masih dipindai saat sync (Dropbox Link + Checklist QA).
 *
 * Task berstatus "approved" (mis. "Siap Upload" di production lokal) TETAP dipindai:
 * di alur Envato file final justru diunggah saat/sesudah task disetujui, dan task bisa
 * dibuat langsung di status itu. Agar task lama yang tidak pernah diunggah tidak dipindai
 * selamanya, task approved hanya dipindai bila dibuat dalam APPROVED_SCAN_WINDOW_DAYS terakhir.
 */

export const APPROVED_SCAN_WINDOW_DAYS = 60;

export function dropboxScanStatusScope(now: Date = new Date()) {
  const since = new Date(now.getTime() - APPROVED_SCAN_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  return {
    OR: [
      { designStatus: null },
      { designStatus: { countsAsApproved: false } },
      { createdTime: { gte: since } },
    ],
  };
}

/** Status cocok dengan scope di atas (cermin logika `where`, untuk tes). */
export function isInDropboxScanScope(
  task: { countsAsApproved: boolean | null; createdTime: Date },
  now: Date = new Date(),
): boolean {
  if (task.countsAsApproved !== true) return true;
  return task.createdTime.getTime() >= now.getTime() - APPROVED_SCAN_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}
