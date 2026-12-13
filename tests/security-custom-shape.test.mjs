// Security nightly 2026-12-13: a cloud copy cannot carry a custom exercise that takes a library exercise's id
// (it would replace that exercise and its rating curve) or has a shape that crashes the exercise screens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validData, customOk } from '../src/core/backup.mjs';
import { buildCustomExercise } from '../src/core/custom.mjs';
import { byId } from './helpers.mjs';

test('a custom exercise with a library id or a broken shape is refused', () => {
  assert.equal(validData({ custom: [{ id: 'barbell-bench-press-medium-grip', R: 1, ranked: true }] }), false);
  assert.equal(validData({ custom: [{ id: 'custom-x', primaryMuscles: 'chest' }] }), false);
  assert.equal(validData({ custom: [{ id: 'custom-x', nameEn: { a: 1 } }] }), false);
  assert.equal(validData({ custom: [{ id: 'custom-' + 'x'.repeat(200) }] }), false);
});

test('a custom exercise made by the app passes', () => {
  const r = buildCustomExercise({ name: 'Cable thing', equipment: 'cable', type: 'weight', primary: ['chest'] }, byId);
  assert.ok(r.ok);
  assert.ok(customOk(r.exercise));
  assert.ok(validData({ custom: [r.exercise] }));
});
