// Two phones of one account (security nightly 2026-12-11, Elia approved the full fix 11.12): a merge keeps both phones'
// workout rewards, never brings back a deleted workout, and never pays a workout twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeData, validData } from '../src/core/backup.mjs';

const w = (id, xp, drachmas, dateKey = '2026-12-10', extra = {}) => ({ id, startedMs: 1, dateKey, entries: [], rewards: { rewarded: true, xp, drachmas, achievements: [], achievementDrachmas: 0, ...extra } });
const game = (xp, drachmas, claimed = {}, unlocked = {}) => ({ id: 'me', xp, drachmas, quests: { claimed }, achievements: { unlocked }, maxRankIndex: 0 });

test('each phone logged a workout offline: both workouts and both rewards are kept', () => {
  const a = { workouts: [w('a', 165, 117)], game: game(165, 117, { q1: true }) };
  const b = { workouts: [w('b', 165, 117)], game: game(165, 117, { q2: true }) };
  const m = mergeData(a, b);
  assert.deepEqual(m.workouts.map((x) => x.id), ['a', 'b']);
  assert.equal(m.game.xp, 330); assert.equal(m.game.drachmas, 234);
  assert.deepEqual(Object.keys(m.game.quests.claimed).sort(), ['q1', 'q2']);
  const again = mergeData(m, { workouts: m.workouts, game: m.game });
  assert.equal(again.game.xp, 330); assert.equal(again.game.drachmas, 234);
});

test('a workout deleted on this phone does not come back and is not paid again', () => {
  const here = { workouts: [w('a', 100, 50)], game: game(200, 100), deleted: { workouts: ['old'] } };
  const remote = { workouts: [w('a', 100, 50), w('old', 100, 50, '2026-12-09')], game: game(200, 100) };
  const m = mergeData(here, remote);
  assert.deepEqual(m.workouts.map((x) => x.id), ['a']);
  assert.equal(m.game.xp, 200); assert.equal(m.game.drachmas, 100);
  assert.deepEqual(m.deleted.workouts, ['old']);
});

test('a workout deleted on the other phone is removed here too', () => {
  const m = mergeData({ workouts: [w('a', 1, 1), w('x', 1, 1)], game: game(2, 2) }, { workouts: [w('a', 1, 1)], game: game(2, 2), deleted: { workouts: ['x'] } });
  assert.deepEqual(m.workouts.map((x) => x.id), ['a']);
  assert.deepEqual(m.deleted.workouts, ['x']);
});

test('the daily limit of rewarded workouts holds across phones, and a shared achievement is paid once', () => {
  const here = { workouts: [w('a1', 10, 5), w('a2', 10, 5)], game: game(20, 10, {}, { first: 1 }) };
  const remote = { workouts: [w('b1', 10, 5), w('b2', 10, 5, '2026-12-11', { achievements: ['first'], achievementDrachmas: 40 })], game: game(20, 10) };
  const m = mergeData(here, remote);
  assert.equal(m.workouts.length, 4);
  assert.equal(m.game.xp, 30); assert.equal(m.game.drachmas, 15); // b1 is past the limit of 2 on 12-10; b2's achievement was paid here
});

test('the deleted list must be a list of ids', () => {
  assert.equal(validData({ deleted: { workouts: ['a'] } }), true);
  assert.equal(validData({ deleted: { workouts: [1] } }), false);
  assert.equal(validData({ deleted: [] }), false);
});
