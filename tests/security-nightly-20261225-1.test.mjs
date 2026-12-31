import test from 'node:test';
import assert from 'node:assert/strict';
import { repairWorkout, validData, planOk, repairPlan, routineOk, repairRoutine, NAME_MAX, NOTES_MAX } from '../src/core/backup.mjs';
import { bumpAllPlannedWeights, routineFromWorkout, againDraft } from '../src/core/routines.mjs';

const hostile = { toString: 1, valueOf: 1 };
const byId = { x: { id: 'x', equipment: 'machine', primaryMuscles: [] } };
const workout = (extra = {}) => ({ id: 'w1', startedMs: 1, dateKey: '2026-12-01', entries: [{ id: 'e', exerciseId: 'x', sets: [{ idx: 0, type: 'normal', done: true, weight: 5000, reps: 5 }] }], ...extra });

test('a name or notes that is not sane text is repaired, not refused', () => {
  const w = workout({ name: hostile, notes: 'n'.repeat(NOTES_MAX + 5) });
  w.entries[0].notes = hostile;
  assert.equal(validData({ workouts: [w] }), true);
  const g = repairWorkout(w);
  assert.equal(g.name, '');
  assert.equal(g.notes.length, NOTES_MAX);
  assert.equal(g.entries[0].notes, '');
  assert.equal(repairWorkout(g), g); // a healthy one is left as it is
  assert.equal(repairWorkout(workout({ name: 'a'.repeat(NAME_MAX - 1) + '😀' })).name, 'a'.repeat(NAME_MAX - 1)); // no half emoji
});
test('saved-from-history and "again" cap the name', () => {
  assert.equal(routineFromWorkout(workout(), byId, { name: 'a'.repeat(500) }).name.length, NAME_MAX);
  assert.equal(againDraft(workout({ name: hostile }), byId).name, '');
});
test('a lifted 5000 kg set never makes the saved copy invalid', () => {
  const routines = [{ id: 'r', name: 'a', entries: [{ id: 'a', exerciseId: 'x', sets: 3, weight: 50 }] }];
  bumpAllPlannedWeights(routines, workout());
  assert.equal(routines[0].entries[0].weight, 1000);
  assert.equal(validData({ workouts: [workout()], routines }), true);
});
test('a long bar text in a plan day or saved workout is refused in a copy and dropped on load', () => {
  const bad = { id: 'a', exerciseId: 'x', sets: 3, bar: 'x'.repeat(1000) };
  const p = { id: 'p', done: [], days: [{ entries: [bad] }] };
  assert.equal(validData({ plans: [p] }), false);
  const fp = repairPlan(p);
  assert.equal(planOk(fp), true);
  assert.equal('bar' in fp.days[0].entries[0], false);
  const fr = repairRoutine({ id: 'r', entries: [bad, { ...bad, bar: null }] });
  assert.equal(routineOk(fr), true);
  assert.equal(fr.entries[1].bar, null);
});
