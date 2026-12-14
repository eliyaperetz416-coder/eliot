// Security nightly 2026-12-14: a huge xp from a damaged cloud copy froze the app (one loop step per level).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { levelFromXp, xpForLevel, XP_MAX } from '../src/core/game.mjs';
import { migrateGame } from '../src/core/gamestate.mjs';
import { mergeData } from '../src/core/backup.mjs';

test('the level of a huge xp is computed at once', () => {
  const t = Date.now();
  for (const x of [1e30, Infinity, -5, NaN, '9e99']) levelFromXp(x);
  assert.ok(Date.now() - t < 100);
  assert.equal(levelFromXp(0).level, 1);
  assert.equal(levelFromXp(99).level, 1);
  assert.equal(levelFromXp(100).level, 2);
  assert.equal(levelFromXp(224).level, 2);
  assert.equal(levelFromXp(225).level, 3);
  for (let L = 1; L < 2000; L += 37) { assert.equal(levelFromXp(xpForLevel(L)).level, L); assert.equal(levelFromXp(xpForLevel(L) - 1).level, Math.max(1, L - 1)); }
});

test('a damaged game state keeps xp and drachmas in range', () => {
  const g = migrateGame({ xp: 1e30, drachmas: -50 });
  assert.equal(g.xp, XP_MAX); assert.equal(g.drachmas, 0);
});

test('achievement drachmas from the other phone are capped and paid once', () => {
  const achievements = JSON.parse(readFileSync(new URL('../src/data/achievements.json', import.meta.url), 'utf8'));
  assert.ok(Math.max(...achievements.map((a) => a.reward)) <= 500, 'ACHIEVEMENT_REWARD_MAX in backup.mjs must stay >= the biggest reward');
  const sets = Array.from({ length: 20 }, () => ({ done: true, type: 'normal', weight: 50, reps: 5 }));
  const w = (id, day) => ({ id, startedMs: 1, dateKey: day, entries: [{ exerciseId: 'x', sets }], rewards: { rewarded: true, xp: 0, drachmas: 0, achievements: ['a1'], achievementDrachmas: 1e9 } });
  const game = () => ({ xp: 0, drachmas: 0, quests: { claimed: {} }, achievements: { unlocked: {} }, maxRankIndex: 0 });
  const m = mergeData({ workouts: [{ id: 'mine', startedMs: 1, dateKey: '2026-12-01', entries: [] }], game: game() }, { workouts: [w('o1', '2026-12-02'), w('o2', '2026-12-03')], game: game() });
  assert.equal(m.game.drachmas, 500);
});
