import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../src/core/workout.mjs';
import * as R from '../src/core/routines.mjs';
import { completeSet } from '../src/core/live.mjs';
import { postWorkout, bestsFrom, recalcAll } from '../src/core/post.mjs';
import { barsFor, cleanBar, barFactor, ratedAs, statKey, entryKey } from '../src/core/bars.mjs';

// The bar choice was removed (27.12). What is left to hold: sets already logged with a bar keep their rating and record marks,
// and everything logged from now on treats the exercise as one.
const { exercises } = JSON.parse(readFileSync(new URL('../src/data/exercises.json', import.meta.url)));
const byId = Object.fromEntries(exercises.map((e) => [e.id, e]));
const T0 = 1_750_000_000_000, DAY = 24 * 3600 * 1000;
const BENCH = byId['barbell-bench-press-medium-grip'], PUSHDOWN = byId['triceps-pushdown'];

/** A posted workout. `old: true` = as an older version stored it: a bar on the entry and no `allBars` mark. */
function workout(entries, start, workouts = [], { old = false } = {}) {
  const w = W.newWorkout({ now: start });
  if (old) delete w.allBars;
  let t = start;
  for (const { ex, bar, sets } of entries) {
    const e = W.addEntry(w, ex, { sets: 0 });
    if (bar) e.bar = bar;
    for (const [weight, reps] of sets) {
      const s = W.addSet(w, e.id); Object.assign(s, { weight, reps });
      completeSet({ workout: w, entryId: e.id, idx: s.idx, now: (t += 1000), bodyweightKg: 80, sex: 'm', workouts, byId });
    }
  }
  const r = postWorkout({ draft: w, workouts, now: t + 1000, byId });
  if (old) { delete r.workout.allBars; r.workouts = recalcAll(r.workouts, byId); r.workout = r.workouts.find((x) => x.id === w.id); }
  return r;
}
const marks = (ws) => ws.map((w) => w.entries.map((e) => e.sets.map((s) => [s.rating, s.prFirst, s.prWeekly, s.prAllTime])));

test('a stored bar is still checked: only a real bar that fits the exercise counts', () => {
  assert.ok(barsFor(BENCH).some((b) => b.id === 'fw-swiss'));
  assert.equal(cleanBar(BENCH, 'fw-swiss'), 'fw-swiss');
  assert.equal(cleanBar(BENCH, 'fw-olympic'), null);
  for (const bad of ['cb-rope', 'constructor', '__proto__', '', 5, {}, null, undefined]) assert.equal(cleanBar(BENCH, bad), null);
  assert.equal(statKey('x', 'cb-rope'), 'x@cb-rope');
  assert.equal(entryKey({ exerciseId: BENCH.id, bar: 'nonsense' }, BENCH), BENCH.id);
});

test('workouts logged with a bar keep their rating and record marks when everything is recalculated after a new workout', () => {
  const a = workout([{ ex: BENCH, sets: [[100, 5]] }], T0, [], { old: true });
  const b = workout([{ ex: BENCH, bar: 'fw-swiss', sets: [[60, 5]] }], T0 + DAY, a.workouts, { old: true });
  const c = workout([{ ex: BENCH, bar: 'fw-swiss', sets: [[70, 5]] }], T0 + 2 * DAY, b.workouts, { old: true });
  assert.equal(b.workout.entries[0].sets[0].prFirst, true);
  assert.equal(c.workout.entries[0].sets[0].prAllTime, true, 'a record on its own bar, though lighter than the straight bar');
  const before = structuredClone(marks(c.workouts));
  const d = workout([{ ex: BENCH, sets: [[80, 5]] }], T0 + 3 * DAY, c.workouts);
  assert.deepEqual(marks(d.workouts.slice(0, 3)), before);
  assert.equal(d.workouts[1].entries[0].bar, 'fw-swiss', 'the stored value is left as it was');
});

test('from now on records compare with every set of the exercise, whatever bar it was done with', () => {
  const a = workout([{ ex: PUSHDOWN, sets: [[30, 10]] }], T0, [], { old: true });
  const b = workout([{ ex: PUSHDOWN, bar: 'cb-rope', sets: [[40, 10]] }], T0 + DAY, a.workouts, { old: true });
  const c = workout([{ ex: PUSHDOWN, sets: [[35, 10]] }], T0 + 2 * DAY, b.workouts);
  assert.equal(c.workout.allBars, true);
  assert.equal(c.workout.entries[0].sets[0].prAllTime, false, '35 is not a record: 40 was done with the rope');
  assert.equal(c.workout.entries[0].sets[0].prFirst, false);
  const d = workout([{ ex: PUSHDOWN, sets: [[45, 10]] }], T0 + 3 * DAY, c.workouts);
  assert.equal(d.workout.entries[0].sets[0].prAllTime, true);
  assert.equal(bestsFrom(d.workouts)[PUSHDOWN.id].weight, 45);
});

test('"last time" is the newest session of the exercise, and a new draft carries no bar', () => {
  const a = workout([{ ex: BENCH, sets: [[100, 5]] }], T0, [], { old: true });
  const b = workout([{ ex: BENCH, bar: 'fw-swiss', sets: [[60, 8]] }], T0 + DAY, a.workouts, { old: true });
  assert.equal(W.previousPerformance(b.workouts, BENCH.id)[0].weight, 60);
  assert.equal(W.repeatWorkout(b.workout).entries[0].bar, undefined);
  assert.ok(R.entriesFromWorkout(b.workout, byId).every((e) => !('bar' in e)));
  const d = R.draftFromEntries([{ exerciseId: BENCH.id, sets: 3, repsMin: 5, repsMax: 8, restSec: 90, weight: null, bar: 'fw-swiss' }], {});
  assert.equal(d.entries[0].bar, undefined);
  W.replaceExercise(b.workout, b.workout.entries[0].id, byId['barbell-squat']);
  assert.equal(b.workout.entries[0].bar, undefined);
});

test('a saved workout that had a bar of its own now follows the exercise: its planned weight rises after any lift', () => {
  const r = { id: 'r', name: 'x', updatedMs: 1, entries: [{ id: 'e', exerciseId: PUSHDOWN.id, sets: 3, repsMin: 8, repsMax: 12, restSec: 90, weight: 20, bar: 'cb-rope' }] };
  const done = { entries: [{ exerciseId: PUSHDOWN.id, sets: [{ type: 'normal', done: true, weight: 30, reps: 10 }] }] };
  assert.equal(R.bumpAllPlannedWeights([r], done, { now: 5 }).length, 1);
  assert.equal(r.entries[0].weight, 30);
  assert.equal(r.entries[0].bar, 'cb-rope', 'the stored value is left as it was (phones on an older version still read it)');
});

test('the hex and safety bar thresholds still rate the sets logged with those bars', () => {
  const DEAD = byId['barbell-deadlift'], SQUAT = byId['barbell-squat'];
  assert.equal(barFactor(DEAD, 'fw-hex'), 1.07);
  assert.equal(barFactor(SQUAT, 'fw-safety'), 0.95);
  assert.equal(ratedAs(DEAD, null), DEAD);
  const plain = workout([{ ex: DEAD, sets: [[150, 5]] }], T0);
  const hex = workout([{ ex: DEAD, bar: 'fw-hex', sets: [[150, 5]] }], T0, [], { old: true });
  const rating = (x) => x.workout.entries[0].sets[0].rating;
  assert.ok(rating(hex) < rating(plain));
  const later = workout([{ ex: BENCH, sets: [[60, 5]] }], T0 + DAY, hex.workouts);
  assert.equal(later.workouts[0].entries[0].sets[0].rating, rating(hex));
  // a set with no bar is rated as before the feature: 100 x 5 bench at 80 kg
  assert.equal(rating(workout([{ ex: BENCH, sets: [[100, 5]] }], T0)), 563);
});
