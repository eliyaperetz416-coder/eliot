import test from 'node:test';
import assert from 'node:assert/strict';
import { validData, routineOk, planOk } from '../src/core/backup.mjs';
import { draftFromEntries } from '../src/core/routines.mjs';

const entry = (o = {}) => ({ id: 'e', exerciseId: 'x', sets: 3, repsMin: 8, repsMax: 12, restSec: 90, weight: null, ...o });
const withR = (e) => ({ routines: [{ id: 'r', entries: [e] }] });

test('profile name must be text up to 40 characters', () => {
  for (const name of [5, true, { a: 1 }, ['x'], 'x'.repeat(41)]) assert.equal(validData({ profile: { name } }), false);
  for (const name of ['Dan', '', 'x'.repeat(40), undefined, null]) assert.equal(validData({ profile: { name } }), true);
});

test('routine entry numbers are bounded', () => {
  for (const o of [{ sets: 1e9 }, { sets: 0 }, { sets: 21 }, { sets: 2.5 }, { sets: '3' }, { repsMax: 1e6 }, { repsMin: -1 }, { restSec: 99999 }, { weight: 1e9 }, { weight: NaN }]) {
    assert.equal(validData(withR(entry(o))), false, JSON.stringify(o));
  }
  assert.equal(validData(withR(entry())), true);
  assert.equal(validData(withR(entry({ weight: 100, restSec: 0 }))), true);
  assert.equal(validData(withR({ id: 'e', exerciseId: 'x', sets: 3 })), true);
});

test('caps on entries, plan days and done list', () => {
  assert.equal(routineOk({ id: 'r', entries: Array.from({ length: 101 }, () => entry()) }), false);
  const day = (n) => ({ id: 'd', entries: Array.from({ length: n }, () => entry()) });
  assert.equal(planOk({ id: 'p', days: [day(3)], done: [] }), true);
  assert.equal(planOk({ id: 'p', days: [day(101)], done: [] }), false);
  assert.equal(planOk({ id: 'p', days: Array.from({ length: 201 }, () => day(1)), done: [] }), false);
  assert.equal(planOk({ id: 'p', days: [day(1)], done: Array.from({ length: 201 }, () => 'a') }), false);
  assert.equal(validData({ plans: [{ id: 'p', days: [day(1)], done: [], x: 1 }] }), true);
});

test('draftFromEntries clamps sets', () => {
  const w = draftFromEntries([entry({ sets: 1e9 })]);
  assert.equal(w.entries[0].sets.length, 20);
  assert.equal(draftFromEntries([entry({ sets: NaN })]).entries[0].sets.length, 1);
});

// Round 2: a friend's shared plan (sets 0, odd reps) must not make a saved workout that gets deleted on load
import { routineEntry, updateEntry, newRoutine, addToRoutine } from '../src/core/routines.mjs';
import { repairRoutine, repairPlan } from '../src/core/backup.mjs';
const ex = { id: 'barbell-bench-press', type: 'weight', equipment: 'barbell' };

test('routineEntry always yields a valid entry', () => {
  for (const p of [{ sets: 0, repsMin: 0, repsMax: 999 }, { sets: 10, repsMin: 5, repsMax: 5 }, { sets: -3 }, { sets: NaN, repsMin: NaN, repsMax: NaN, restSec: NaN, weight: 1e9 }, { sets: 1e9, repsMin: 1e9, repsMax: 1e9 }, { sets: 'x', repsMin: null }]) {
    const e = routineEntry(ex, p);
    assert.equal(routineOk({ id: 'r', entries: [e] }), true, JSON.stringify(p));
    assert.ok(e.sets >= 1 && e.repsMax >= e.repsMin);
  }
});
test('updateEntry keeps entry valid', () => {
  const r = newRoutine({ name: 'x' }); addToRoutine(r, [ex]);
  for (const p of [{ sets: NaN, repsMin: NaN, restSec: NaN }, { sets: 99, repsMax: 999, weight: '1e9' }]) { updateEntry(r, r.entries[0].id, p); assert.equal(routineOk(r), true); }
});
test('repair clamps numbers instead of dropping, but drops broken shape', () => {
  const bad = { id: 'r', entries: [entry({ sets: 0, repsMax: 1e6, restSec: -5, weight: 1e9 })] };
  assert.equal(routineOk(bad), false);
  const fixed = repairRoutine(bad);
  assert.equal(routineOk(fixed), true);
  assert.equal(fixed.entries[0].exerciseId, 'x');
  assert.equal(repairRoutine({ entries: [] }), null);
  assert.equal(repairRoutine({ id: 'r', entries: 'x' }), null);
  assert.equal(routineOk(repairRoutine({ id: 'r', entries: Array.from({ length: 150 }, () => entry({ sets: 0 })) })), true);
  const p = repairPlan({ id: 'p', days: [{ id: 'd', entries: [entry({ sets: 0 })] }], done: ['a', 5] });
  assert.equal(planOk(p), true);
  assert.equal(repairPlan({ id: 'p', days: 'x', done: [] }), null);
});
