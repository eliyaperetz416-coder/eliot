import test from 'node:test';
import assert from 'node:assert/strict';
import { repRecords, RECORD_REPS } from '../src/core/charts.mjs';

const set = (weight, reps, extra = {}) => ({ done: true, type: 'normal', weight, reps, ...extra });
const w = (t, ...sets) => ({ startedMs: t, entries: [{ exerciseId: 'bench', sets }] });

test('the rows are 3, 5, 8, 10 and 12 reps', () => assert.deepEqual(RECORD_REPS, [3, 5, 8, 10, 12]));

test('each row takes the heaviest weight lifted for at least that many reps', () => {
  const rows = repRecords([w(1, set(100, 3), set(80, 10)), w(2, set(90, 5), set(100, 2))], 'bench');
  assert.deepEqual(rows.map((r) => r.best?.weight ?? null), [100, 90, 80, 80, null]);
});

test('warm-ups, undone sets, no weight and impossible numbers are left out', () => {
  const rows = repRecords([w(1, set(120, 12, { type: 'warmup' }), set(130, 12, { done: false }), set(0, 12), set(5000, 12), set(40, 12))], 'bench');
  assert.deepEqual(rows.map((r) => r.best?.weight), [40, 40, 40, 40, 40]);
  assert.deepEqual(repRecords([w(1, set(50, 5))], 'squat').map((r) => r.best), [null, null, null, null, null]);
});

test('the same weight: more reps win, then the first time', () => {
  const rows = repRecords([w(5, set(60, 8)), w(9, set(60, 9)), w(11, set(60, 9))], 'bench');
  assert.deepEqual(rows[0].best, { weight: 60, done: 9, t: 9 });
});
