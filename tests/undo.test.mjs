import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/core/workout.mjs';

const ex = (id) => ({ id, type: 'weight', ranked: true, family: 'squat' });
function three() {
  const w = W.newWorkout();
  for (const id of ['a', 'b', 'c']) W.addEntry(w, ex(id));
  return w;
}

test('undo a deleted set: it returns to its place with its numbers, later changes stay', () => {
  const w = three(), e = w.entries[0];
  while (e.sets.length < 3) W.addSet(w, e.id);
  e.sets.forEach((s, i) => { s.weight = 10 * (i + 1); });
  const undo = W.removeSetUndoable(w, e.id, 1);
  assert.deepEqual(e.sets.map((s) => [s.idx, s.weight]), [[0, 10], [1, 30]]);
  e.sets[0].weight = 15;
  assert.equal(undo(), true);
  assert.deepEqual(e.sets.map((s) => [s.idx, s.weight]), [[0, 15], [1, 20], [2, 30]]);
  assert.equal(undo(), false, 'a second tap changes nothing');
});

test('undo a removed exercise: same place, and its superset is linked again', () => {
  const w = three();
  const [a, b, c] = w.entries;
  W.linkSuperset(w, a.id);
  const group = a.supersetGroup;
  assert.ok(group && b.supersetGroup === group);
  const undo = W.removeEntryUndoable(w, b.id);
  assert.deepEqual(w.entries.map((e) => e.id), [a.id, c.id]);
  assert.equal(a.supersetGroup, null);
  assert.equal(undo(), true);
  assert.deepEqual(w.entries.map((e) => e.id), [a.id, b.id, c.id]);
  assert.equal(a.supersetGroup, group);
  assert.equal(b.supersetGroup, group);
  assert.equal(undo(), false);
});

test('undo does nothing when the exercise of the set is gone', () => {
  const w = three(), e = w.entries[0];
  const undo = W.removeSetUndoable(w, e.id, 0);
  W.removeEntry(w, e.id);
  assert.equal(undo(), false);
});
