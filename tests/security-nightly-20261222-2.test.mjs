import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeData, validData, overCaps } from '../src/core/backup.mjs';
import { migrateSettings } from '../src/core/settings.mjs';
import { yearRecap } from '../src/core/year.mjs';

const keys = (p, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${p}${i}`, 1]));

test('two valid copies with 1500 blob keys each merge to a valid copy', () => {
  const a = { blobs: keys('a', 1500), renames: {}, bases: {} };
  const b = { blobs: keys('b', 1500), renames: {}, bases: {} };
  assert.ok(validData(a) && validData(b));
  const m = mergeData(a, b);
  assert.equal(Object.keys(m.blobs).length, 2000);
  assert.ok(Object.keys(m.blobs).slice(0, 1500).every((k) => k.startsWith('a')), 'local keys kept first');
  assert.ok(validData(m));
});

test('bases and renames are capped too, and a polluted local copy is capped', () => {
  const m = mergeData({ bases: keys('x', 1999), renames: { __proto__: 1 } }, { bases: keys('y', 1500), renames: {} });
  assert.equal(Object.keys(m.bases).length, 2000);
  assert.ok(validData(m));
  assert.equal(Object.keys(mergeData({ blobs: keys('z', 3000) }, {}).blobs).length, 2000);
});

test('overCaps reports too many keys (account full, not a stuck invalid-local)', () => {
  assert.equal(overCaps({ bases: keys('q', 2001) }), true);
  assert.equal(overCaps({ bases: keys('q', 2000) }), false);
});

test('migrateSettings keeps only sane backup-reminder times', () => {
  const now = Date.now();
  for (const bad of [1e300, 'x', {}, [], NaN, -5, now + 5 * 86400000]) assert.equal(migrateSettings({ lastExportAt: bad }).lastExportAt, null);
  assert.equal(migrateSettings({ lastExportAt: now - 1000 }).lastExportAt, now - 1000);
  assert.equal(migrateSettings({ reminderSnoozedUntil: 1e300 }).reminderSnoozedUntil, null);
  const snooze = now + 7 * 86400000;
  assert.equal(migrateSettings({ reminderSnoozedUntil: snooze }).reminderSnoozedUntil, snooze);
});

test('year recap never shows Infinity', () => {
  const w = (stats) => ({ id: 'w' + Math.random(), dateKey: '2026-03-01', entries: [], stats });
  const r = yearRecap([w({ volume: 1e999, workingSets: 1e300, prs: 'x', durationSec: Infinity }), w({ volume: 5, workingSets: 2 })], 2026, {});
  for (const v of Object.values(r.current)) assert.ok(Number.isFinite(v) && v <= 1e9, String(v));
});
