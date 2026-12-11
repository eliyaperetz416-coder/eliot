// Security nightly 2026-12-11: two phones of one account each posted a workout offline; after the merge the account kept
// both workouts but only one phone's xp and drachmas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeData } from '../src/core/backup.mjs';

const w = (id, xp, drachmas) => ({ id, startedMs: 1, entries: [], rewards: { rewarded: true, xp, drachmas, achievements: [], achievementDrachmas: 0 } });
const game = (xp, drachmas, claimed = {}) => ({ id: 'me', xp, drachmas, quests: { claimed }, achievements: { unlocked: {} }, maxRankIndex: 0 });

test('rewards of a workout only the other phone has are added once', () => {
  const a = { workouts: [w('a', 165, 117)], game: game(165, 117, { q1: true }) };
  const b = { workouts: [w('b', 165, 117)], game: game(165, 117, { q2: true }) };
  const m = mergeData(a, b);
  assert.equal(m.workouts.length, 2);
  assert.equal(m.game.xp, 330); assert.equal(m.game.drachmas, 234);
  assert.deepEqual(Object.keys(m.game.quests.claimed).sort(), ['q1', 'q2']);
  // merging again with a copy that already has both workouts adds nothing
  const again = mergeData(m, { workouts: m.workouts, game: m.game });
  assert.equal(again.game.xp, 330); assert.equal(again.game.drachmas, 234);
});

test('a workout without rewards adds nothing', () => {
  const m = mergeData({ workouts: [w('a', 10, 5)], game: game(10, 5) }, { workouts: [{ id: 'b', startedMs: 2, entries: [] }], game: game(0, 0) });
  assert.equal(m.game.xp, 10); assert.equal(m.game.drachmas, 5);
});
