import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/core/routines.mjs';

const byId = {
  a: { id: 'a', type: 'weight', ranked: true, family: 'squat' },
  b: { id: 'b', type: 'weight', ranked: true, family: 'ohp' },
};
const set = (type, weight, reps) => ({ type, weight, reps, done: true });
const old = {
  name: 'Legs', entries: [
    { exerciseId: 'a', restSec: 150, notes: 'today only', supersetGroup: 'g1', sets: [set('warmup', 40, 10), set('normal', 100, 5), set('drop', 80, 8)] },
    { exerciseId: 'b', restSec: 90, supersetGroup: 'g1', sets: [set('normal', 50, 6)] },
    { exerciseId: 'gone', restSec: 90, sets: [set('normal', 1, 1)] },
  ],
};

test('save as a saved workout: same exercises, sets, reps, rest and warm-ups; no planned weight; unknown exercises left out', () => {
  const r = R.routineFromWorkout(old, byId, { name: 'Legs' });
  assert.equal(r.name, 'Legs');
  assert.deepEqual(r.entries.map((e) => [e.exerciseId, e.sets, e.repsMin, e.repsMax, e.restSec, e.weight, e.notes]), [['a', 2, 5, 8, 150, null, ''], ['b', 1, 6, 6, 90, null, '']]);
  assert.deepEqual(r.entries[0].warmups, [{ weight: null, reps: 10 }]);
  assert.equal(old.entries[0].sets.length, 3, 'the workout in history is untouched');
});

test('do it again: set types and supersets as they were, weights from the last time each exercise was done, nothing ticked', () => {
  const previous = (id) => (id === 'a' ? [{ type: 'normal', weight: 110, reps: 4 }, { type: 'drop', weight: 90, reps: 7 }] : []);
  const w = R.againDraft(old, byId, { previous });
  assert.equal(w.name, 'Legs');
  assert.equal(w.routineId, null);
  assert.deepEqual(w.entries[0].sets.map((s) => [s.type, s.weight, s.reps, s.done]), [['warmup', 55, 10, false], ['normal', 110, 4, false], ['drop', 90, 7, false]]);
  assert.ok(w.entries[0].supersetGroup && w.entries[0].supersetGroup === w.entries[1].supersetGroup);
  assert.notEqual(w.entries[0].supersetGroup, 'g1');
  assert.equal(w.entries.length, 2);
});

test('repeat the last workout skips a WOD and a workout with nothing to repeat', () => {
  const wod = { wod: { id: 'x' }, entries: [] };
  const gone = { entries: [{ exerciseId: 'gone', sets: [set('normal', 1, 1)] }] };
  assert.equal(R.lastRepeatable([old, wod, gone], byId), old);
  assert.equal(R.lastRepeatable([wod, gone], byId), null);
});
