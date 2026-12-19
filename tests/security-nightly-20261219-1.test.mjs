// Security nightly 2026-12-19: bad times and achievement dates must not break screens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validData, mergeData, MAX_TOTAL_ENTRIES } from '../src/core/backup.mjs';
import { migrateGame } from '../src/core/gamestate.mjs';
import { cleanUnlocked } from '../src/core/achievements.mjs';

const W = (o = {}) => ({ id: 'w1', startedMs: Date.UTC(2026, 11, 1), dateKey: '2026-12-01', entries: [], ...o });

test('real workouts pass; absurd times are refused', () => {
  assert.equal(validData({ workouts: [W({ endedMs: Date.UTC(2026, 11, 1, 1) })] }), true);
  for (const bad of [1e300, NaN, Infinity, 8.64e15 + 1, -1e300]) {
    assert.equal(validData({ workouts: [W({ startedMs: bad })] }), false, String(bad));
    assert.equal(validData({ workouts: [W({ endedMs: bad })] }), false);
    assert.equal(validData({ workouts: [W({ createdMs: bad })] }), false);
    assert.equal(validData({ workouts: [W()], bodyweight: [{ dateKeyTime: 'a', kg: 80, ms: bad }] }), false);
  }
  assert.equal(validData({ workouts: [W({ endedMs: null })], bodyweight: [{ dateKeyTime: 'a', kg: 80, ms: null }] }), true);
  assert.equal(validData({ workouts: [W({ entries: [{ sets: [{ doneAt: 1e300 }] }] })] }), false);
});

test('total entries cap', () => {
  const many = Array.from({ length: 11 }, (_, i) => W({ id: 'w' + i, entries: Array.from({ length: 100 }, () => ({ sets: [] })) }));
  assert.equal(validData({ workouts: many }), true);
  assert.equal(MAX_TOTAL_ENTRIES, 50000);
  const big = Array.from({ length: 501 }, (_, i) => W({ id: 'w' + i, entries: Array.from({ length: 100 }, () => ({ sets: [] })) }));
  assert.equal(validData({ workouts: big }), false);
});

test('achievement dates are cleaned', () => {
  assert.deepEqual(cleanUnlocked({ a: '2026-12-01', b: 'garbage', c: 5, d: '9999-99-99' }), { a: '2026-12-01' });
  assert.deepEqual(migrateGame({ achievements: { unlocked: { x: 'garbage', y: '2026-01-02' } } }).achievements.unlocked, { y: '2026-01-02' });
  const g = (u) => ({ ...migrateGame({}), achievements: { unlocked: u } });
  const m = mergeData({ workouts: [W()], game: g({ ok: '2026-01-01' }) }, { workouts: [W({ id: 'w2' })], game: g({ bad: 'garbage', ok2: '2026-02-02' }) });
  assert.deepEqual(m.game.achievements.unlocked, { ok2: '2026-02-02', ok: '2026-01-01' });
});

test('format helpers show a dash for bad times', async () => {
  globalThis.localStorage ??= { getItem: () => null, setItem() {} };
  const { formatDate, formatDateTime, fmtTime } = await import('../src/ui/format.js');
  for (const bad of [NaN, 1e300, 8.64e15 + 1, Infinity, 'x', undefined]) {
    assert.equal(formatDate(bad), '—'); assert.equal(formatDateTime(bad), '—'); assert.equal(fmtTime({ weekday: 'long' }, bad), '—');
  }
  assert.notEqual(formatDate(8.64e15), '—');
  assert.notEqual(formatDate(Date.now()), '—');
});
