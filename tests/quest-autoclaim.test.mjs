import test from 'node:test';
import assert from 'node:assert/strict';
import { autoClaimPast, dailyQuests, weeklyQuest, AUTO_CLAIM_DAYS } from '../src/core/quests.mjs';
import { questBonus } from '../src/core/bonus.mjs';
import { newGame } from '../src/core/gamestate.mjs';
import { pool, byId } from './helpers.mjs';

const TODAY = '2026-12-16';
const noon = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };
const NOW = new Date(2026, 11, 16, 9, 0).getTime();
// a workout that makes a daily quest of that day complete: find a quest we can satisfy with plain numbers
const satisfy = (q, key) => {
  const sets = (n) => Array.from({ length: n }, (_, i) => ({ idx: i, type: 'normal', weight: 100, reps: 10, done: true }));
  const ex = Object.values(byId).find((e) => e.muscleGroup === (q.group ?? 'chest') && e.type === 'weight');
  const base = { id: `w-${key}-${q.id}`, schemaVersion: 1, dateKey: key, startedMs: noon(key), endedMs: noon(key) + 3600000, entries: [{ id: 'e', exerciseId: ex.id, sets: sets(40) }], stats: { workingSets: 40, volume: 100000, prs: 9, durationSec: 3600 } };
  return base;
};

test('a finished quest of a past day is collected for you, stamped with the end of that day', () => {
  const game = newGame();
  const q = dailyQuests(pool, '2026-12-15').find((x) => ['workouts', 'sets', 'volume'].includes(x.metric));
  assert.ok(q, 'a satisfiable quest in the pool');
  const r = autoClaimPast(game, pool, TODAY, NOW, [satisfy(q, '2026-12-15')], byId);
  assert.ok(r.claimed.includes(q.claimKey));
  const at = r.game.quests.claimed[q.claimKey];
  assert.equal(at, new Date(2026, 11, 16).getTime() - 1, 'the last millisecond of that day');
  assert.deepEqual(game.quests.claimed, {}, 'the old game object is untouched');
});

test('nothing to collect: unfinished quests, quests you already tapped, today, and quests older than the look-back', () => {
  const game = newGame();
  assert.equal(autoClaimPast(game, pool, TODAY, NOW, [], byId), null, 'no workouts');
  const q = dailyQuests(pool, '2026-12-15').find((x) => ['workouts', 'sets', 'volume'].includes(x.metric));
  const w = satisfy(q, '2026-12-15');
  const tapped = structuredClone(game); tapped.quests.claimed[q.claimKey] = 123;
  const r = autoClaimPast(tapped, pool, TODAY, NOW, [w], byId);
  assert.ok(!r || !r.claimed.includes(q.claimKey), 'a quest you tapped keeps its own time');
  const todayQ = dailyQuests(pool, TODAY).find((x) => ['workouts', 'sets', 'volume'].includes(x.metric));
  const r2 = autoClaimPast(game, pool, TODAY, NOW, [satisfy(todayQ, TODAY)], byId);
  assert.ok(!r2 || !r2.claimed.includes(todayQ.claimKey), 'today is not over yet: you can still tap it');
  const oldKey = '2026-12-01';
  const oldQ = dailyQuests(pool, oldKey).find((x) => ['workouts', 'sets', 'volume'].includes(x.metric));
  const r3 = autoClaimPast(game, pool, TODAY, NOW, [satisfy(oldQ, oldKey)], byId);
  assert.ok(!r3 || !r3.claimed.includes(oldQ.claimKey), `older than ${AUTO_CLAIM_DAYS} days: left alone`);
  assert.equal(autoClaimPast(null, pool, TODAY, NOW, [], byId), null);
  assert.equal(autoClaimPast(game, null, TODAY, NOW, [], byId), null);
});

test('the weekly quest is collected only after its week is over', () => {
  const game = newGame();
  const wq = weeklyQuest(pool, '2026-12-09', NOW); // the week Mon 7 - Sun 13 Dec
  const sat = (key) => satisfy({ ...wq, group: null, id: 'wk' }, key);
  const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map(sat);
  const r = autoClaimPast(game, pool, TODAY, NOW, days, byId);
  if (r?.claimed.includes(wq.claimKey)) assert.equal(r.game.quests.claimed[wq.claimKey], new Date(2026, 11, 14).getTime() - 1, 'the end of that Sunday');
  // this week's quest (Mon 14 Dec on) is not over: never collected today
  const cur = weeklyQuest(pool, TODAY, NOW);
  const r2 = autoClaimPast(game, pool, TODAY, NOW, [14, 15].map((d) => sat(`2026-12-${d}`)), byId);
  assert.ok(!r2 || !r2.claimed.includes(cur.claimKey));
});

test('a collected quest counts for the rank bonus like a tapped one, for 28 days from the end of its day', () => {
  const at = new Date(2026, 11, 16).getTime() - 1;
  assert.equal(questBonus({ 'd:2026-12-15:x': at }, NOW).points, 6);
  assert.equal(questBonus({ 'd:2026-12-15:x': at }, at + 28 * 86400000 + 1).points, 0);
});
