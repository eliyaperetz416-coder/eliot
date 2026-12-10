// Security nightly 2026-12-10: a cloud snapshot with a workout dateKey that is not "YYYY-MM-DD" text locked the app for good.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validData } from '../src/core/backup.mjs';

const w = (dateKey) => ({ id: 'w1', startedMs: 1, entries: [], dateKey });
test('a workout or bodyweight day key must be YYYY-MM-DD text', () => {
  assert.equal(validData({ workouts: [w('2026-12-08')] }), true);
  assert.equal(validData({ workouts: [w(undefined)] }), true);
  for (const bad of [['2026-12-08'], 20261208, { a: 1 }, '8.12.2026', '']) assert.equal(validData({ workouts: [w(bad)] }), false, JSON.stringify(bad));
  assert.equal(validData({ bodyweight: [{ dateKeyTime: 'x', dateKey: ['2026-12-08'] }] }), false);
  assert.equal(validData({ bodyweight: [{ dateKeyTime: 'x', dateKey: '2026-12-08' }] }), true);
});
