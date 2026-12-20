import test from 'node:test';
import assert from 'node:assert/strict';
import { routineOk, planOk, folderOk, validData, repairRoutine, repairPlan, repairFolder, NAME_MAX } from '../src/core/backup.mjs';

const R = (o = {}) => ({ id: 'r1', name: 'Push', notes: '', entries: [{ id: 'e1', exerciseId: 'x' }], ...o });
test('real names stay valid (Hebrew, emoji, 100 chars)', () => {
  for (const name of ['יום חזה', 'Push 💪', 'a'.repeat(NAME_MAX), '']) assert.ok(routineOk(R({ name })), name);
  assert.deepEqual(repairRoutine(R({ name: 'יום חזה 💪', notes: 'x' })), R({ name: 'יום חזה 💪', notes: 'x' }));
});
test('non-text or huge names and notes are refused', () => {
  for (const name of [123, {}, [], true, 'a'.repeat(NAME_MAX + 1)]) { assert.ok(!routineOk(R({ name }))); assert.ok(!validData({ routines: [R({ name })] })); }
  assert.ok(!routineOk(R({ notes: 5 }))); assert.ok(!routineOk(R({ notes: 'n'.repeat(5000) })));
  assert.ok(!folderOk({ id: 'f', name: 'a'.repeat(101) }));
});
test('warm-ups must be a short list of objects', () => {
  for (const warmups of ['abc', {}, new Array(5).fill({}), [1]]) assert.ok(!routineOk(R({ entries: [{ id: 'e', warmups }] })));
  assert.ok(routineOk(R({ entries: [{ id: 'e', warmups: [{ weight: 20, reps: 5 }] }] })));
});
test('plan and day names are checked', () => {
  const P = (o = {}, d = {}) => ({ id: 'p', done: [], days: [{ id: 'd', entries: [], ...d }], ...o });
  assert.ok(planOk(P()));
  assert.ok(!planOk(P({ name: 7 }))); assert.ok(!planOk(P({}, { name: {} }))); assert.ok(!planOk(P({}, { nameKey: 'k'.repeat(500) })));
});
test('repair turns bad values into capped text and keeps the workout', () => {
  const r = repairRoutine(R({ name: 123, notes: {}, entries: [{ id: 'e', warmups: 'abc', notes: 'n'.repeat(5000) }] }));
  assert.equal(r.name, '123'); assert.equal(r.notes, ''); assert.deepEqual(r.entries[0].warmups, []); assert.equal(r.entries[0].notes.length, 2000);
  assert.ok(routineOk(r));
  assert.equal(repairRoutine(R({ name: {} })).name, ''); assert.equal(repairRoutine(R({ name: 'a'.repeat(900) })).name.length, NAME_MAX);
  assert.ok(planOk(repairPlan({ id: 'p', name: 5, done: [], days: [{ id: 'd', name: [], entries: [{ id: 'e', warmups: [1, {}] }] }] })));
  assert.equal(repairFolder({ id: 'f', name: 9 }).name, '9');
});
