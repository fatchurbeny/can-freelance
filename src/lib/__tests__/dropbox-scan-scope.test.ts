import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropboxScanStatusScope, isInDropboxScanScope, APPROVED_SCAN_WINDOW_DAYS } from '../dropbox-scan-scope';

const now = new Date('2026-12-09T09:10:00Z');
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

test('task baru berstatus approved ("Siap Upload") tetap dipindai', () => {
  assert.equal(isInDropboxScanScope({ countsAsApproved: true, createdTime: daysAgo(0) }, now), true);
});

test('task belum approved / tanpa status selalu dipindai', () => {
  assert.equal(isInDropboxScanScope({ countsAsApproved: false, createdTime: daysAgo(400) }, now), true);
  assert.equal(isInDropboxScanScope({ countsAsApproved: null, createdTime: daysAgo(400) }, now), true);
});

test('task approved lama di luar jendela tidak dipindai lagi', () => {
  assert.equal(isInDropboxScanScope({ countsAsApproved: true, createdTime: daysAgo(APPROVED_SCAN_WINDOW_DAYS + 1) }, now), false);
});

test('where Prisma memuat cabang createdTime untuk task approved', () => {
  const scope = dropboxScanStatusScope(now);
  assert.deepEqual(scope.OR[0], { designStatus: null });
  assert.deepEqual(scope.OR[1], { designStatus: { countsAsApproved: false } });
  assert.deepEqual(scope.OR[2], { createdTime: { gte: daysAgo(APPROVED_SCAN_WINDOW_DAYS) } });
});
