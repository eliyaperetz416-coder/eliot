// Two phones of one account (security nightly 2026-12-11, Elia approved the full fix 11.12): a merge keeps both phones'
// workout rewards, never brings back a deleted workout, and never pays a workout twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeData, validData } from '../src/core/backup.mjs';

// 20 done sets, each a record: the workout is worth up to 750 XP / 380 drachmas, more than the rewards these tests store
const big = () => [{ exerciseId: 'x', sets: Array.from({ length: 20 }, () => ({ done: true, type: 'normal', weight: 50, reps: 5, prAllTime: true })) }];
const w = (id, xp, drachmas, dateKey = '2026-12-10', extra = {}) => ({ id, startedMs: 1, dateKey, entries: big(), rewards: { rewarded: true, xp, drachmas, achievements: [], achievementDrachmas: 0, ...extra } });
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
  const here = { workouts: [w('a1', 10, 5), w('a2', 10, 5)], game: game(20, 10, {}, { first: '2026-12-01' }) };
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

// Security nightly 2026-12-12: the attacker team found that a Shake, a Boost and a streak milestone active on both phones were paid twice.
test('a shake, boost and milestone used on both phones are paid once', async () => {
  const { applyPost, newGame } = await import('../src/core/gamestate.mjs');
  const set = () => ({ done: true, type: 'normal', weight: 50, reps: 5 });
  const wk = (id, dateKey) => ({ id, startedMs: Date.parse(dateKey + 'T10:00:00Z'), dateKey, entries: [{ exerciseId: 'x', sets: [set(), set(), set(), set()] }] });
  let g = newGame(); const hist = [];
  for (let d = 5; d <= 10; d++) { const x = wk('h' + d, `2026-12-${String(d).padStart(2, '0')}`); hist.push(x); g = applyPost({ game: g, workout: x, workouts: [...hist], byId: {}, now: Date.parse(x.dateKey) }).game; }
  g.inventory.shakeActive = true; g.inventory.boostActive = true;
  const post = (phone, x) => { const workouts = [...phone.workouts, x]; return { workouts, game: applyPost({ game: phone.game, workout: x, workouts, byId: {}, now: Date.parse(x.dateKey) }).game }; };
  const start = { workouts: hist, game: g };
  const A = post(structuredClone(start), wk('A1', '2026-12-11'));
  const B = post(structuredClone(start), wk('B1', '2026-12-11'));
  const one = post(post(structuredClone(start), wk('A1', '2026-12-11')), wk('B1', '2026-12-11'));
  const m = mergeData(B, A);
  assert.ok(m.game.xp <= one.game.xp && m.game.drachmas <= one.game.drachmas, `merged ${m.game.xp}/${m.game.drachmas} vs one phone ${one.game.xp}/${one.game.drachmas}`);
  assert.ok(m.game.xp > B.game.xp, 'the other phone\'s base XP is still added');
});

test('a crafted reward is never worth more than the workout, and a doubled id is paid once', () => {
  const here = { workouts: [], game: game(0, 0) };
  here.workouts = [w('mine', 10, 10, '2026-12-01')];
  const forged = { ...w('f', 1e9, 1e9, '2026-12-02'), entries: [{ exerciseId: 'x', sets: [{ done: true, type: 'normal', weight: 50, reps: 5 }] }] };
  const m = mergeData(here, { workouts: [forged, forged, w('d', 100, 50, '2026-12-03'), w('d', 100, 50, '2026-12-03')], game: game(0, 0) });
  assert.ok(m.game.xp < 1000 && m.game.drachmas < 1000);
  assert.deepEqual(m.workouts.map((x) => x.id), ['mine', 'f', 'd']);
  const once = mergeData(here, { workouts: [w('d', 100, 50, '2026-12-03')], game: game(0, 0) });
  const twice = mergeData(here, { workouts: [w('d', 100, 50, '2026-12-03'), w('d', 100, 50, '2026-12-03')], game: game(0, 0) });
  assert.equal(twice.game.xp, once.game.xp); assert.equal(twice.game.drachmas, once.game.drachmas);
});

test('this phone\'s own deletions are kept when the deleted list is full', () => {
  const theirs = Array.from({ length: 500 }, (_, k) => 't' + k);
  const m = mergeData({ workouts: [w('a', 1, 1)], game: game(0, 0), deleted: { workouts: ['mine-del'] } }, { workouts: [], game: game(0, 0), deleted: { workouts: theirs } });
  assert.ok(m.deleted.workouts.includes('mine-del'));
  assert.equal(m.deleted.workouts.length, 500);
});

// Gamification note 12.12: the other phone's milestone must not block a milestone this phone has not reached yet.
test('a milestone this phone has not reached is left for this phone to pay later', () => {
  const streak = (current, milestonesPaid = []) => ({ current, best: current, lastWorkoutDate: '2026-12-10', milestonesPaid, broken: null });
  const here = { workouts: [w('mine', 10, 10, '2026-12-09')], game: { ...game(0, 0), streak: streak(3) } };
  const other = { workouts: [w('o', 10, 60, '2026-12-10', { drachmasBase: 10, milestones: [{ days: 7, drachmas: 50 }] })], game: game(0, 0) };
  const m = mergeData(here, other);
  assert.deepEqual(m.game.streak?.milestonesPaid ?? [], []);
  assert.equal(m.game.drachmas, 10);
  const reached = mergeData({ ...here, game: { ...here.game, streak: streak(7) } }, other);
  assert.deepEqual(reached.game.streak.milestonesPaid, [7]);
  assert.equal(reached.game.drachmas, 60);
});
