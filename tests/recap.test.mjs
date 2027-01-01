import test from 'node:test';
import assert from 'node:assert/strict';
import { recapWindow, monthRecap, previousMonth, daysInMonth, rankAtStartOf, nextMonth } from '../src/core/recap.mjs';

const byId = {
  bench: { id: 'bench', muscleGroup: 'chest', type: 'weight', ranked: true },
  squat: { id: 'squat', muscleGroup: 'quads', type: 'weight', ranked: true },
  plank: { id: 'plank', muscleGroup: 'abs', type: 'time' },
  run: { id: 'run', muscleGroup: 'other', type: 'cardio' },
};
const set = (weight, reps, extra = {}) => ({ done: true, type: 'normal', weight, reps, ...extra });
const w = (dateKey, entries = [], stats = {}) => ({ id: dateKey, dateKey, startedMs: Date.parse(`${dateKey}T10:00:00Z`), entries: entries.map(([exerciseId, ...sets]) => ({ exerciseId, sets })), stats: { workingSets: 10, volume: 1000, prs: 0, durationSec: 3600, ...stats } });

test('it is on show on the 1st to the 3rd, for the month that ended', () => {
  assert.equal(recapWindow('2027-01-01'), '2026-12');
  assert.equal(recapWindow('2027-02-03'), '2027-01');
  assert.equal(recapWindow('2027-02-04'), null);
  assert.equal(recapWindow('2027-01-31'), null);
  assert.equal(recapWindow('nonsense'), null);
  assert.equal(previousMonth('2027-01'), '2026-12');
  assert.equal(nextMonth('2026-12'), '2027-01');
  assert.equal(daysInMonth('2028-02'), 29);
});

test('only the month itself is counted, against the month before', () => {
  const r = monthRecap([w('2026-11-30'), w('2026-12-01'), w('2026-12-01'), w('2026-12-31', [], { prs: 2 }), w('2027-01-01')], '2026-12', byId);
  assert.equal(r.current.workouts, 3); assert.equal(r.current.days, 2); assert.equal(r.current.minutes, 180); assert.equal(r.current.prs, 2);
  assert.equal(r.previous.workouts, 1); assert.equal(r.hasPrevious, true); assert.equal(r.empty, false);
  assert.equal(r.trained.length, 31);
  assert.deepEqual(r.trained.map((on, i) => (on ? i + 1 : 0)).filter(Boolean), [1, 31]);
});

test('the biggest lift: an all-time record beats a heavier ordinary set; warm-ups and impossible numbers are left out', () => {
  const r = monthRecap([w('2026-12-02', [['squat', set(140, 3, { rating: 400 })], ['bench', set(100, 2, { rating: 300, prAllTime: true }), set(900, 5, { type: 'warmup' }), set(5000, 5, { rating: 999 })]])], '2026-12', byId);
  assert.deepEqual(r.record, { exerciseId: 'bench', weight: 100, reps: 2, isRecord: true });
  const plain = monthRecap([w('2026-12-02', [['squat', set(140, 3, { rating: 400 })], ['bench', set(100, 2, { rating: 300 })]])], '2026-12', byId);
  assert.deepEqual(plain.record, { exerciseId: 'squat', weight: 140, reps: 3, isRecord: false });
});

test('the muscle with the most working sets; cardio does not count', () => {
  const r = monthRecap([w('2026-12-02', [['run', set(0, 600), set(0, 600), set(0, 600)], ['bench', set(60, 8), set(60, 8)], ['plank', set(0, 40)]])], '2026-12', byId);
  assert.deepEqual(r.muscle, { group: 'chest', sets: 2 });
});

test('an empty month, and workouts without entries or stats, do not break it', () => {
  const r = monthRecap([], '2026-12', byId);
  assert.equal(r.empty, true); assert.equal(r.record, null); assert.equal(r.muscle, null);
  assert.equal(monthRecap([{ id: 'x', startedMs: Date.parse('2026-12-15T10:00:00Z') }], '2026-12', byId).current.workouts, 1);
});

test('the rank at the start of a month sees only what came before it', () => {
  const ranked = { a: { id: 'a', muscleGroup: 'chest', type: 'weight', ranked: true }, b: { id: 'b', muscleGroup: 'back', type: 'weight', ranked: true }, c: { id: 'c', muscleGroup: 'quads', type: 'weight', ranked: true } };
  const ws = [w('2026-12-05', [['a', set(60, 5, { rating: 200 })], ['b', set(60, 5, { rating: 200 })], ['c', set(60, 5, { rating: 200 })]])];
  assert.equal(rankAtStartOf(ws, '2026-12', ranked).pending, true);
  assert.equal(rankAtStartOf(ws, '2027-01', ranked).pending, false);
  assert.ok(rankAtStartOf(ws, '2027-01', ranked).rating >= 200);
});
