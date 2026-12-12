// Security nightly 2026-12-12: a cloud copy with a plan or saved workout missing its lists must not get in,
// because Today and Plans read plan.days/plan.done and routine.entries at every start.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validData, planOk, routineOk } from '../src/core/backup.mjs';
import { readFileSync } from 'node:fs';
import { generatePlan } from '../src/core/generator.mjs';
import { exercises } from './helpers.mjs';

test('a plan or saved workout without its lists is refused', () => {
  assert.equal(validData({ plans: [{ id: 'p-evil' }] }), false);
  assert.equal(validData({ plans: [{ id: 'p', days: [{ week: 1, day: 1 }], done: [] }] }), false);
  assert.equal(validData({ plans: [{ id: 'p', days: [], done: [1] }] }), false);
  assert.equal(validData({ routines: [{ id: 'r' }] }), false);
  assert.equal(validData({ routines: [{ id: 'r', entries: ['x'] }] }), false);
});

test('normal plans and saved workouts still pass', () => {
  assert.ok(routineOk({ id: 'r', name: 'A', entries: [], createdMs: 1 }));
  assert.ok(routineOk({ id: 'r', entries: [{ exerciseId: 'squat', sets: 3 }] }));
  assert.ok(planOk({ id: 'p', days: [{ week: 1, day: 1, entries: [{ exerciseId: 'squat' }] }], done: ['p:1:1'] }));
  assert.ok(validData({ plans: [{ id: 'p', days: [], done: [] }], routines: [{ id: 'r', entries: [] }] }));
});

test('a plan made by the app passes', () => {
  const cal = JSON.parse(readFileSync(new URL('../src/data/calibration.json', import.meta.url), 'utf8'));
  const plan = generatePlan({ seed: 'test' }, { exercises, ratios: cal.ratios }, 1_750_000_000_000);
  assert.ok(planOk(plan));
});
