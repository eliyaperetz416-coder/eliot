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
