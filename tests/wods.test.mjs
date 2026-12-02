import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { repsIn, roundCount, schemeText, repsPerRound, loadFor, cleanScore, scoreValue, bestsByWod, isPr, buildWodWorkout, clock, clockState, FORMATS, SCORE_TYPES } from '../src/core/wods.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../src/data/${f}`, import.meta.url)));
const wods = read('wods.json').wods;
const ids = new Set([...read('exercises.json').exercises, ...read('extra-exercises.json').exercises].map((e) => e.id));
const byId = Object.fromEntries(wods.map((w) => [w.id, w]));

test('every workout is complete and uses real exercises', () => {
  assert.ok(wods.length >= 25);
  const seen = new Set();
  for (const w of wods) {
    assert.ok(!seen.has(w.id), `duplicate ${w.id}`); seen.add(w.id);
    assert.ok(w.name && ['girl', 'hero'].includes(w.kind), w.id);
    assert.ok(FORMATS.includes(w.format) && SCORE_TYPES.includes(w.score), w.id);
    if (w.format === 'amrap' || w.format === 'emom') assert.ok(w.minutes > 0, `${w.id} minutes`);
    assert.ok(w.movements.length >= 1);
    for (const m of w.movements) {
      assert.ok(ids.has(m.ex), `${w.id}: unknown exercise ${m.ex}`);
      assert.ok(m.reps != null || m.dist || m.max, `${w.id}: ${m.ex} needs reps, a distance or max`);
      if (m.load) assert.ok(m.load.m > m.load.f && m.load.f > 0, `${w.id}: loads`);
    }
    const schemes = w.movements.filter((m) => Array.isArray(m.reps)).map((m) => m.reps.length);
    assert.ok(new Set(schemes).size <= 1, `${w.id}: one scheme length`);
  }
  for (const id of ['cindy', 'fran', 'grace', 'helen', 'murph', 'dt']) assert.ok(byId[id], id);
});

test('rounds, schemes and loads', () => {
  assert.equal(schemeText(byId.fran), '21-15-9');
  assert.equal(roundCount(byId.fran), 3);
  assert.equal(roundCount(byId.helen), 3);
  assert.equal(repsIn(byId.fran.movements[0], 1), 15);
  assert.equal(repsPerRound(byId.cindy), 30);
  assert.deepEqual(loadFor(byId.fran.movements[0], { sex: 'm' }), { kg: 43, bw: null });
  assert.deepEqual(loadFor(byId.fran.movements[0], { sex: 'f' }), { kg: 29, bw: null });
  assert.equal(loadFor(byId.fran.movements[0], { sex: 'm', division: 'scaled' }).kg, 27.5);
  assert.equal(loadFor(byId.linda.movements[0], { bodyweightKg: 80 }).kg, 120);
  assert.equal(loadFor(byId.cindy.movements[0]), null);
});

test('scores: validation, comparison and personal bests', () => {
  assert.deepEqual(cleanScore('time', { seconds: 245 }), { type: 'time', seconds: 245 });
  assert.equal(cleanScore('time', { seconds: 0 }), null);
  assert.equal(cleanScore('time', { seconds: 999999 }), null);
  assert.deepEqual(cleanScore('rounds', { rounds: 18, reps: 7 }), { type: 'rounds', rounds: 18, reps: 7 });
  assert.equal(cleanScore('rounds', { rounds: 0, reps: 0 }), null);
  assert.equal(cleanScore('reps', { reps: 'abc' }), null);
  assert.ok(scoreValue({ type: 'time', seconds: 200 }) > scoreValue({ type: 'time', seconds: 250 }), 'faster is better');
  assert.ok(scoreValue({ type: 'time', seconds: 1500 }) > scoreValue({ type: 'time', capped: true, reps: 160 }), 'finished beats capped');
  assert.ok(scoreValue({ type: 'rounds', rounds: 15, reps: 0 }) > scoreValue({ type: 'rounds', rounds: 14, reps: 29 }));
  const a = buildWodWorkout({ id: 'a', wod: byId.fran, division: 'rx', score: { type: 'time', seconds: 400 }, startedMs: 0, endedMs: 400000 });
  assert.equal(a.wod.pr, true, 'the first result is a PR');
  assert.equal(a.entries.length, 0);
  const b = buildWodWorkout({ id: 'b', wod: byId.fran, division: 'rx', score: { type: 'time', seconds: 450 }, startedMs: 0, endedMs: 1e6, workouts: [a] });
  assert.equal(b.wod.pr, false);
  const c = buildWodWorkout({ id: 'c', wod: byId.fran, division: 'scaled', score: { type: 'time', seconds: 500 }, startedMs: 0, endedMs: 2e6, workouts: [a, b] });
  assert.equal(c.wod.pr, true, 'scaled has its own best');
  const best = bestsByWod([a, b, c]);
  assert.equal(best.fran.rx.id, 'a'); assert.equal(best.fran.scaled.id, 'c');
  assert.equal(isPr([a, b, c], 'fran', 'rx', { type: 'time', seconds: 399 }), true);
});

test('clock', () => {
  assert.equal(clock(65), '1:05'); assert.equal(clock(3725), '1:02:05');
  const s = clockState(byId.cindy, 61000);
  assert.equal(Math.round(s.remaining), 1139); assert.equal(s.done, false);
  assert.equal(clockState(byId.cindy, 1200000).done, true);
  const e = clockState(byId.chelsea, 125000);
  assert.equal(e.minute, 3); assert.equal(Math.round(e.secInMinute), 55);
  assert.equal(clockState(byId.fran, 5000).remaining, null);
  assert.equal(clockState(byId.fran, 5000, 10).remaining, 595);
});

test('WODs add rank points: 12 each and 6 more for a personal best, last 28 days, at most 36', async () => {
  const { wodBonus, PARTS } = await import('../src/core/bonus.mjs');
  const now = 100 * 86400000;
  const r = (days, pr) => ({ id: `${days}-${pr}`, endedMs: now - days * 86400000, entries: [], wod: { id: 'fran', division: 'rx', pr } });
  assert.deepEqual(wodBonus([r(1, true), r(2, false), r(40, true)], now), { points: 30, done: 2, prs: 1 });
  assert.equal(wodBonus(Array.from({ length: 10 }, (_, i) => r(i, true)), now).points, PARTS.WOD_MAX);
  assert.equal(wodBonus([{ id: 'x', endedMs: now, entries: [] }], now).points, 0, 'normal workouts do not count');
});

test('a WOD result has a date key (calendar, "done today") and a WOD can be planned in the week', async () => {
  const { dateKey } = await import('../src/core/workout.mjs');
  const S = await import('../src/core/schedule.mjs');
  const w = buildWodWorkout({ id: 'd', wod: byId.cindy, division: 'rx', score: { type: 'rounds', rounds: 10, reps: 0 }, startedMs: Date.UTC(2026, 10, 18, 9), endedMs: Date.UTC(2026, 10, 18, 9, 20) });
  assert.equal(w.dateKey, dateKey(Date.UTC(2026, 10, 18, 9)));
  let s = S.addEntry(S.EMPTY_SCHEDULE, 2, { kind: 'wod', ref: 'fran', name: 'Fran' }, 'w1');
  assert.deepEqual(s.days[2], [{ id: 'w1', kind: 'wod', ref: 'fran', name: 'Fran' }]);
  s = S.addEntry(s, 2, { kind: 'activity', type: 'running' }, 'a1');
  assert.equal(s.days[2].length, 2, 'a WOD and an activity on one day');
  assert.equal(S.addEntry(S.EMPTY_SCHEDULE, 3, { kind: 'wod', ref: '<script>' }, 'x').days[3], undefined, 'a bad id is dropped');
  const { planPayload } = await import('../src/core/crew.mjs');
  const p = planPayload({ schedule: s, routines: [], workouts: [], todayKey: '2026-11-18' });
  assert.deepEqual(p.days[2][0], { k: 'activity', n: 'Fran' }, 'friends see only the name');
});

test('time cap and progress series', async () => {
  const { progressSeries, CAP_CHOICES } = await import('../src/core/wods.mjs');
  assert.ok(CAP_CHOICES.includes(20));
  assert.deepEqual(cleanScore('time', { capped: true, reps: 180, seconds: 1200 }), { type: 'time', capped: true, reps: 180, seconds: 1200 });
  assert.equal(clockState(byId.murph, 1200000, 20).done, true, 'the cap ends a for-time workout');
  const mk = (id, ms, score) => buildWodWorkout({ id, wod: byId.cindy, division: 'rx', score, startedMs: ms - 1, endedMs: ms });
  const a = mk('a', 1000, { type: 'rounds', rounds: 12, reps: 15 }), b = mk('b', 2000, { type: 'rounds', rounds: 14, reps: 0 });
  assert.deepEqual(progressSeries([b, a], byId.cindy, 'rx').map((p) => p.v), [12.5, 14]);
  const f1 = buildWodWorkout({ id: 'f1', wod: byId.fran, division: 'rx', score: { type: 'time', seconds: 330 }, startedMs: 0, endedMs: 5 });
  const f2 = buildWodWorkout({ id: 'f2', wod: byId.fran, division: 'rx', score: { type: 'time', capped: true, reps: 70, seconds: 600 }, startedMs: 0, endedMs: 6 });
  assert.deepEqual(progressSeries([f1, f2], byId.fran, 'rx').map((p) => p.v), [5.5], 'a capped result is not a time');
  assert.equal(progressSeries([f1], byId.fran, 'scaled').length, 0);
});
