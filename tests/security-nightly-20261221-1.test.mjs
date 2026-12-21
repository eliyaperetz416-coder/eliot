import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/core/workout.mjs';
import { validData, overCaps } from '../src/core/backup.mjs';

const ex = { id: 'bench-press' };
const base = () => ({ profile: null, bodyweight: [], workouts: [], routines: [], folders: [], plans: [], custom: [], blobs: {}, game: null, settings: {}, renames: {}, requests: [], bases: {}, notes: {}, model: null, schedule: null, crew: null, deleted: { workouts: [] } });
const finish = (w) => { w.endedMs = Date.now(); w.entries.forEach((e) => e.sets.forEach((s) => { s.weight = 50; s.reps = 5; s.done = true; s.doneAt = Date.now(); })); return w; };

test('addSet stops at the cap and the workout stays valid', () => {
  const w = W.newWorkout({ now: Date.now() }); const e = W.addEntry(w, ex);
  for (let i = 0; i < 400; i++) W.addSet(w, e.id);
  assert.equal(e.sets.length, W.MAX_SETS_PER_ENTRY);
  assert.equal(W.addSet(w, e.id), null);
  const d = base(); d.workouts = [finish(w)];
  assert.ok(validData(d));
});
test('addEntry stops at the cap', () => {
  const w = W.newWorkout({ now: Date.now() });
  for (let i = 0; i < 150; i++) W.addEntry(w, ex);
  assert.equal(w.entries.length, W.MAX_ENTRIES_PER_WORKOUT);
  assert.equal(W.addEntry(w, ex), null);
});
test('clampWorkout repairs an oversized workout; overCaps does not call it "account full"', () => {
  const w = W.newWorkout({ now: Date.now() }); const e = W.addEntry(w, ex);
  for (let i = 0; i < 199; i++) e.sets.push({ ...e.sets[0] });
  for (let i = 0; i < 100; i++) w.entries.push({ ...e, sets: [{ ...e.sets[0] }] });
  const d = base(); d.workouts = [finish(w)];
  assert.ok(!validData(d)); assert.ok(!overCaps(d));
  assert.ok(W.clampWorkout(w));
  assert.ok(validData(d));
  assert.ok(!W.clampWorkout(w));
});
