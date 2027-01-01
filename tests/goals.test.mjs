import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTarget, cleanGoals, withGoal, goalOf, goalProgress, newlyReached, markReached, GOALS_MAX, mergeGoals } from '../src/core/goals.mjs';
import { mergeData, validData } from '../src/core/backup.mjs';

test('a typed goal must be a sensible positive number', () => {
  assert.equal(cleanTarget('100'), 100); assert.equal(cleanTarget('62,55'), 62.6); assert.equal(cleanTarget(80), 80);
  for (const bad of ['', '  ', '0', '-5', 'abc', '1e9', 5001, null, undefined, NaN, Infinity]) assert.equal(cleanTarget(bad), null, String(bad));
});

test('saved goals are made safe', () => {
  const out = cleanGoals({ bench: { target: 100 }, curl: { target: '30', done: true }, bad: { target: 'x' }, '': { target: 5 }, '__proto__': { target: 5 }, 'a b': { target: 5 }, arr: [1], str: 'x' });
  assert.deepEqual(Object.keys(out).sort(), ['bench', 'curl']);
  assert.deepEqual(out.curl, { target: 30, done: true });
  assert.deepEqual(cleanGoals(null), {}); assert.deepEqual(cleanGoals([1]), {}); assert.deepEqual(cleanGoals('x'), {});
  assert.equal(Object.getPrototypeOf(cleanGoals(JSON.parse('{"__proto__":{"target":5}}'))), Object.prototype);
  assert.equal({}.target, undefined);
});

test('at most GOALS_MAX goals are kept', () => {
  const raw = Object.fromEntries(Array.from({ length: GOALS_MAX + 20 }, (_, i) => [`e${i}`, { target: 10 }]));
  assert.equal(Object.keys(cleanGoals(raw)).length, GOALS_MAX);
  assert.equal(goalOf(withGoal(cleanGoals(raw), 'brand-new', 10), 'brand-new'), null, 'a full list refuses a new one');
});

test('setting, changing and removing a goal', () => {
  let g = withGoal({}, 'bench', '100', 1000);
  assert.deepEqual(g, { bench: { target: 100, at: 1000 } });
  g = markReached(g, ['bench']); assert.equal(g.bench.done, true);
  g = withGoal(g, 'bench', 120, 2000); assert.deepEqual(g.bench, { target: 120, at: 2000 }, 'a new target is not reached yet');
  assert.deepEqual(withGoal(g, 'bench', '', 3000), { bench: { target: null, at: 3000 } }, 'removed, and remembered as removed');
  assert.equal(goalOf(withGoal(g, 'bench', null), 'bench'), null);
  assert.deepEqual(withGoal({}, 'bench', null), {}, 'nothing to remove');
  assert.equal(goalOf(g, 'constructor'), null); assert.equal(goalOf(g, 'bench').target, 120);
  assert.deepEqual(withGoal({}, '__proto__', 5), {});
});

test('progress is capped at 100 and flags reached', () => {
  assert.deepEqual(goalProgress(50, 100), { pct: 50, reached: false });
  assert.deepEqual(goalProgress(99.9, 100), { pct: 99, reached: false });
  assert.deepEqual(goalProgress(130, 100), { pct: 100, reached: true });
  assert.deepEqual(goalProgress(null, 100), { pct: 0, reached: false });
  assert.deepEqual(goalProgress(10, 0), { pct: 0, reached: false });
});

test('a goal is celebrated once, when the best reaches it', () => {
  const byId = { curl: { id: 'curl', type: 'weight' } };
  const ws = [{ id: 'a', startedMs: 1, entries: [{ exerciseId: 'curl', sets: [{ done: true, weight: 30, reps: 5, metric: 35 }] }] }];
  assert.deepEqual(newlyReached({ curl: { target: 40 } }, ws, byId), []);
  assert.deepEqual(newlyReached({ curl: { target: 35 } }, ws, byId), [{ id: 'curl', target: 35, best: 35 }]);
  assert.deepEqual(newlyReached({ curl: { target: 35, done: true } }, ws, byId), []);
  assert.deepEqual(newlyReached({ gone: { target: 1 } }, ws, byId), [], 'an exercise that no longer exists is skipped');
});

test('two phones: the latest change of each goal wins, and a removed goal does not come back', () => {
  const a = withGoal({}, 'bench', 100, 1000);
  const b = withGoal(a, 'bench', 110, 2000);
  assert.equal(goalOf(mergeGoals(a, b), 'bench').target, 110);
  assert.equal(goalOf(mergeGoals(b, a), 'bench').target, 110);
  const removed = withGoal(b, 'bench', null, 3000);
  assert.equal(goalOf(removed, 'bench'), null);
  assert.equal(goalOf(mergeGoals(a, removed), 'bench'), null);
  assert.equal(goalOf(mergeGoals(removed, b), 'bench'), null);
  const again = withGoal(removed, 'bench', 90, 4000);
  assert.equal(goalOf(mergeGoals(removed, again), 'bench').target, 90);
  assert.deepEqual(mergeGoals(withGoal(a, 'squat', 140, 500), withGoal({}, 'deadlift', 180, 500)), { bench: { target: 100, at: 1000 }, squat: { target: 140, at: 500 }, deadlift: { target: 180, at: 500 } });
});

test('a change beats what it replaces even when the other phone\'s clock is ahead', () => {
  const fast = withGoal({}, 'bench', 100, 9e12);
  const next = withGoal(fast, 'bench', 105, 1000);
  assert.equal(goalOf(mergeGoals(fast, next), 'bench').target, 105);
});

test('reached on either phone stays reached', () => {
  const a = withGoal({}, 'bench', 100, 1000);
  assert.equal(mergeGoals(a, markReached(a, ['bench'])).bench.done, true);
});

test('the account copy: merge keeps goals, a bad map is refused, no goals adds no key', () => {
  const a = withGoal({}, 'bench', 100, 1000);
  assert.equal(mergeData({ workouts: [] }, { workouts: [], goals: a }).goals.bench.target, 100);
  assert.equal(mergeData({ workouts: [], goals: a }, { workouts: [] }).goals.bench.target, 100);
  assert.equal('goals' in mergeData({ workouts: [] }, { workouts: [] }), false);
  assert.equal(validData({ goals: a }), true);
  assert.equal(validData({ goals: [1] }), false);
  assert.equal(validData({ goals: Object.fromEntries(Array.from({ length: 601 }, (_, i) => [`x${i}`, { target: 1 }])) }), false);
});
