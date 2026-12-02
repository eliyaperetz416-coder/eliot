import test from 'node:test';
import assert from 'node:assert/strict';
import { rankBonus, volumeBonus, balanceBonus, activityBonus, goalBonus, PARTS, MAIN_GROUPS, MAX_BONUS, MAX_FADING } from '../src/core/bonus.mjs';
import { BONUS } from '../src/core/consistency.mjs';

const DAY = 86400000;
const now = new Date(2026, 9, 14, 18, 0).getTime(); // a Wednesday
const w = (daysAgo, volume = 1000, groups = ['chest'], id = null) => ({ id: id ?? `w${daysAgo}-${volume}`, endedMs: now - daysAgo * DAY, stats: { volume }, entries: groups.map((g) => ({ exerciseId: `ex-${g}`, sets: [{ done: true, type: 'normal' }] })) });
const byId = Object.fromEntries(MAIN_GROUPS.map((g) => [`ex-${g}`, { id: `ex-${g}`, muscleGroup: g, ranked: true }]));

test('volume: 1.2 points per 1% more than your usual week, capped, zero without history', () => {
  assert.equal(volumeBonus([w(1, 1000)], now).points, 0, 'no earlier weeks to compare with');
  const base = [w(10, 1000), w(17, 1000), w(24, 1000), w(31, 1000)]; // average week = 1000
  assert.equal(volumeBonus([...base, w(1, 1100)], now).points, 12, '+10% = 12 points');
  assert.equal(volumeBonus([...base, w(1, 5000)], now).points, PARTS.VOLUME_MAX, 'capped');
  assert.equal(volumeBonus([...base, w(1, 800)], now).points, 0, 'less volume never subtracts');
});

test('balance: 2.4 points per main group trained this week, plus evenness once all ten are ranked', () => {
  const week = [w(1, 100, ['chest', 'back', 'quads']), w(10, 100, ['abs'])];
  assert.equal(balanceBonus(week, byId, {}, now).coverPoints, 7, 'three groups (old workouts do not count)');
  const even = Object.fromEntries(MAIN_GROUPS.map((g) => [`ex-${g}`, 500]));
  assert.equal(balanceBonus(week, byId, even, now).balancePoints, PARTS.BALANCE_MAX);
  assert.equal(balanceBonus(week, byId, { ...even, 'ex-abs': 250 }, now).balancePoints, 6, 'weakest group at half of the strongest: about half the points');
  const missing = { ...even }; delete missing['ex-abs'];
  assert.equal(balanceBonus(week, byId, missing, now).balancePoints, 0, 'a group with no rating gives no balance points');
});

test('activity points are permanent: 2 per training day, +1 per all-time PR set (at most 2 a day), up to 100', () => {
  const set = (pr) => ({ done: true, type: 'normal', prAllTime: pr });
  const lift = (daysAgo, prs, id) => ({ id, endedMs: now - daysAgo * DAY, entries: [{ exerciseId: 'ex-chest', sets: [set(prs > 0), set(prs > 1), set(prs > 2)] }] });
  assert.deepEqual(activityBonus([], now), { points: 0, days: 0, prs: 0 });
  assert.equal(activityBonus([lift(1, 0, 'a')], now).points, 2);
  assert.equal(activityBonus([lift(1, 1, 'a')], now).points, 3);
  assert.equal(activityBonus([lift(1, 3, 'a')], now).points, 4, 'at most 2 PRs count per day');
  assert.equal(activityBonus([lift(1, 0, 'a'), lift(1, 0, 'b')], now).points, 2, 'a second workout the same day adds nothing');
  const tooShort = { id: 'x', endedMs: now - DAY, entries: [{ exerciseId: 'ex-chest', sets: [set(true), set(false)] }] };
  assert.equal(activityBonus([tooShort], now).points, 0, 'a workout with fewer than 3 working sets does not count');
  const wod = { id: 'wod', endedMs: now - 2 * DAY, wod: { score: '5:00', pr: true }, entries: [] };
  assert.equal(activityBonus([wod], now).points, 3, 'a WOD counts as a training day and its personal best as a PR');
  const year = Array.from({ length: 300 }, (_, i) => lift(i + 1, 2, `y${i}`));
  assert.equal(activityBonus(year, now).points, PARTS.ACTIVITY_MAX);
  assert.equal(activityBonus(year, now + 400 * DAY).points, PARTS.ACTIVITY_MAX, 'it never fades');
});

test('weekly goal: 6 points for each of the last 5 Monday-to-Sunday weeks with enough training days', () => {
  const week = (monday, n) => Array.from({ length: n }, (_, i) => ({ id: `g${monday}-${i}`, endedMs: monday + i * DAY + 3600000 }));
  const monday = new Date(2026, 9, 12).getTime(); // the Monday of the current week
  const ws = [...week(monday, 3), ...week(monday - 7 * DAY, 3), ...week(monday - 14 * DAY, 2)];
  const r = goalBonus(ws, now, 3);
  assert.equal(r.weeks, 2); assert.equal(r.points, 12);
  assert.equal(goalBonus(ws, now, 2).weeks, 3);
  assert.equal(goalBonus([], now, 3).points, 0);
});

test('the total is the sum of the parts and never passes the maximum', () => {
  const r = rankBonus({ workouts: [], byId, ratings: {}, now });
  assert.equal(r.total, 0);
  assert.equal(MAX_FADING, 300, 'the parts that fade add up to at most 300 (v1.54.4)');
  assert.equal(MAX_BONUS, 400, 'Elia 02.12: at most 400 on top of strength');
  assert.equal(MAX_FADING, BONUS.MAX + 36 + 24 + 12 + 30 + 78 + 36);
  const daily = Array.from({ length: 250 }, (_, i) => w(i, 1000 + (i === 1 ? 9000 : 0), MAIN_GROUPS, `d${i}`));
  const even = Object.fromEntries(MAIN_GROUPS.map((g) => [`ex-${g}`, 500]));
  const full = rankBonus({ workouts: daily, byId, ratings: even, now, weeklyGoal: 3 });
  assert.ok(full.total <= MAX_BONUS);
  assert.equal(full.total, Object.values(full.parts).reduce((n, p) => n + p.points, 0));
  assert.equal(full.parts.activity.points, 100, '250 training days fill the activity points');
});

test('quests: claimed quests give LP for 28 days (6 per daily, 24 per weekly), capped; the amounts match the quest pool', async () => {
  const { questBonus } = await import('../src/core/bonus.mjs');
  const pool = JSON.parse((await import('node:fs')).readFileSync(new URL('../src/data/quests.json', import.meta.url), 'utf8'));
  assert.deepEqual([PARTS.QUEST_DAILY_LP, PARTS.QUEST_WEEKLY_LP], [pool.reward.daily, pool.reward.weekly]);
  const claims = { 'd:2026-10-13:d_finish': now - DAY, 'd:2026-10-12:d_sets': now - 2 * DAY, 'w:2026-10-12:w_vol': now - DAY, 'd:2026-08-01:old': now - 60 * DAY };
  assert.equal(questBonus(claims, now).points, 6 + 6 + 24);
  assert.equal(questBonus(claims, now).claimed, 3);
  const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`d:${i}:x`, now - 1000]));
  assert.equal(questBonus(many, now).points, PARTS.QUEST_MAX);
  assert.equal(rankBonus({ workouts: [], byId, ratings: {}, now, claims }).parts.quests.points, 36);
});

test('weakest report: untrained groups first, then the lowest rating; each ranked group gets a next-division target', async () => {
  const { weakestGroups, starterExercise, bonusTips } = await import('../src/core/weakest.mjs');
  const exercises = Object.values(byId).map((e) => ({ ...e, R: 100, type: 'weight', equipment: 'barbell', family: 'f' }));
  const by = Object.fromEntries(exercises.map((e) => [e.id, e]));
  const bests = { 'ex-chest': { rating: 500, reps: 5, weight: 80 }, 'ex-back': { rating: 300, reps: 8, weight: 60 } };
  const ratings = { 'ex-chest': 500, 'ex-back': 300 };
  const list = weakestGroups({ ratings, bests, byId: by, exercises, bodyweightKg: 80 });
  assert.equal(list.length, 10);
  assert.deepEqual(list.slice(-2).map((x) => x.group), ['back', 'chest'], 'ranked groups come last, weakest of them first');
  assert.equal(list[0].rating, 0); assert.equal(list[0].target, null); assert.ok(list[0].ex, 'an untrained group gets a starter exercise');
  const back = list.find((x) => x.group === 'back');
  assert.ok(back.target.rating > 300 && back.target.load > 0, 'a next-division load');
  assert.equal(starterExercise('chest', exercises).id, 'ex-chest');
  const tips = bonusTips({ workouts: [], byId: by, ratings: {}, now, claims: {} });
  assert.ok(tips.length >= 5 && tips[0].missing >= tips[tips.length - 1].missing, 'biggest gap first');
  assert.equal(tips.find((x) => x.id === 'cover').groups.length, 10);
});
