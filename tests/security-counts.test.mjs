import test from 'node:test';
import assert from 'node:assert/strict';
import { validData, EMPTY_DATA, MAX_COUNTS } from '../src/core/backup.mjs';

const w = (i) => ({ id: `w${i}`, startedMs: 1e12 + i, entries: [] });
test('a copy with far more items than any real account is refused; a big real one passes', () => {
  assert.equal(validData({ ...EMPTY_DATA, workouts: Array.from({ length: 3000 }, (_, i) => w(i)) }), true);
  assert.equal(validData({ ...EMPTY_DATA, workouts: Array.from({ length: MAX_COUNTS.workouts }, (_, i) => w(i)) }), true);
  assert.equal(validData({ ...EMPTY_DATA, workouts: Array.from({ length: MAX_COUNTS.workouts + 1 }, (_, i) => w(i)) }), false);
  assert.equal(validData({ ...EMPTY_DATA, routines: Array.from({ length: MAX_COUNTS.routines + 1 }, (_, i) => ({ id: `r${i}`, entries: [] })) }), false);
  assert.equal(validData({ ...EMPTY_DATA, deleted: { workouts: Array.from({ length: 601 }, (_, i) => `x${i}`) } }), false);
  assert.equal(validData({ ...EMPTY_DATA, blobs: Object.fromEntries(Array.from({ length: 2001 }, (_, i) => [`k${i}`, 1])) }), false);
});
test('too many entries in one workout or sets in one entry is refused', () => {
  assert.equal(validData({ ...EMPTY_DATA, workouts: [{ ...w(1), entries: Array.from({ length: 101 }, () => ({ sets: [] })) }] }), false);
  assert.equal(validData({ ...EMPTY_DATA, workouts: [{ ...w(1), entries: [{ sets: Array.from({ length: 201 }, () => ({})) }] }] }), false);
  assert.equal(validData({ ...EMPTY_DATA, workouts: [{ ...w(1), entries: Array.from({ length: 100 }, () => ({ sets: Array.from({ length: 200 }, () => ({})) })) }] }), true);
});
