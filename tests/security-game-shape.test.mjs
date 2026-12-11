// Security nightly 2026-12-11: a cloud copy whose game state had the wrong shape locked the app at every start.
import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateGame, healStreak } from '../src/core/gamestate.mjs';

test('migrateGame cleans a streak and counters of the wrong shape', () => {
  const g = migrateGame({ xp: 'lots', drachmas: NaN, streak: { current: '3', best: Infinity, lastWorkoutDate: ['2026-12-08'], milestonesPaid: 7, broken: { brokenOn: 5 } } });
  assert.equal(g.xp, 0); assert.equal(g.drachmas, 0);
  assert.deepEqual(g.streak.milestonesPaid, []); assert.equal(g.streak.lastWorkoutDate, null); assert.equal(g.streak.broken, null);
  assert.equal(g.streak.current, 0); assert.equal(g.streak.best, 0);
  assert.equal(migrateGame({ streak: 'x' }).streak.current, 0);
});

test('a good game state is kept as it is', () => {
  const s = { current: 4, best: 9, lastWorkoutDate: '2026-12-08', milestonesPaid: [7], broken: null };
  const g = migrateGame({ xp: 120, drachmas: 33, streak: s });
  assert.equal(g.xp, 120); assert.equal(g.drachmas, 33); assert.deepEqual(g.streak, s);
});

test('healStreak does not throw after migrateGame on the attack shape', () => {
  const g = migrateGame({ streak: { milestonesPaid: 7, current: 1, lastWorkoutDate: '2026-12-01' } });
  const w = { id: 'w', startedMs: Date.parse('2026-12-10T10:00:00Z'), dateKey: '2026-12-10', wod: { id: 'fran', score: 300 }, entries: [], stats: { workingSets: 0 } };
  assert.doesNotThrow(() => healStreak(g, [w], '2026-12-11'));
});
