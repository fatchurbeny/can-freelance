import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncDueIn, SCHEDULE_GRACE_MS } from '../sync-schedule';

const MIN = 60_000;
const INTERVAL = 15 * MIN;
const tick = Date.parse('2026-12-09T09:45:00Z');
const oldConfig = tick - 7 * 24 * 60 * MIN;

test('tick cron 15 menit berikutnya langsung menjalankan sync (tidak meloncat ke 30 menit)', () => {
  // Sync terakhir mulai 1,7 dtk sesudah tick dan selesai ±10 dtk kemudian; tick berikutnya 15 menit sesudahnya
  const lastStartedAt = tick + 1_700;
  const next = tick + INTERVAL + 1_100;
  assert.equal(syncDueIn({ now: next, intervalMs: INTERVAL, lastStartedAt, configUpdatedAt: oldConfig }), 0);
});

test('panggilan di tengah interval tetap dilewati', () => {
  const remaining = syncDueIn({ now: tick + 5 * MIN, intervalMs: INTERVAL, lastStartedAt: tick, configUpdatedAt: oldConfig });
  assert.equal(remaining, 10 * MIN - SCHEDULE_GRACE_MS);
});

test('config baru diubah: hitung mundur dari waktu perubahan', () => {
  const configUpdatedAt = tick + 10 * MIN;
  const remaining = syncDueIn({ now: tick + 12 * MIN, intervalMs: INTERVAL, lastStartedAt: tick, configUpdatedAt });
  assert.equal(remaining, 13 * MIN - SCHEDULE_GRACE_MS);
});

test('belum pernah sync dan config lama: langsung jalan', () => {
  assert.equal(syncDueIn({ now: tick, intervalMs: INTERVAL, lastStartedAt: 0, configUpdatedAt: oldConfig }), 0);
});
