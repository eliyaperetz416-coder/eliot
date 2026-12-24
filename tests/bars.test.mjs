import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../src/core/workout.mjs';
import { completeSet } from '../src/core/live.mjs';
import { postWorkout, bestsFrom, ratingsOf, barBests, recalcAll, afterEdit } from '../src/core/post.mjs';
import { overallRating, ratingForSet } from '../src/core/ranks.mjs';
import { BARS, barsFor, cleanBar, statKey, entryKey, lastBarOf, applyLastBars, barName } from '../src/core/bars.mjs';

const { exercises } = JSON.parse(readFileSync(new URL('../src/data/exercises.json', import.meta.url)));
const byId = Object.fromEntries(exercises.map((e) => [e.id, e]));
const T0 = 1_750_000_000_000, DAY = 24 * 3600 * 1000;
const BENCH = byId['barbell-bench-press-medium-grip'], PUSHDOWN = byId['triceps-pushdown'];

/** One finished workout: entries = [{ ex, bar, sets: [[weight, reps], ...] }] */
function workout(entries, start, workouts = []) {
  const w = W.newWorkout({ now: start });
  let t = start;
  for (const { ex, bar, sets } of entries) {
    const e = W.addEntry(w, ex, { sets: 0 });
    if (bar) W.setEntryBar(w, e.id, ex, bar);
    for (const [weight, reps] of sets) {
      const s = W.addSet(w, e.id); Object.assign(s, { weight, reps });
      completeSet({ workout: w, entryId: e.id, idx: s.idx, now: (t += 1000), bodyweightKg: 80, sex: 'm', workouts, byId });
    }
  }
  return postWorkout({ draft: w, workouts, now: t + 1000, byId });
}

test('the catalogue has the 17 bars, each fits at least one exercise, and every family list only names real bars', () => {
  assert.equal(BARS.length, 17);
  const used = new Set();
  for (const ex of exercises) for (const b of barsFor(ex)) used.add(b.id);
  for (const b of BARS) assert.ok(used.has(b.id), `${b.id} fits no exercise`);
});

test('only what fits: bench offers free bars, a cable pushdown offers attachments, a named one offers none', () => {
  assert.deepEqual(barsFor(BENCH).map((b) => b.id), ['fw-olympic', 'fw-swiss', 'fw-cambered', 'fw-duffalo']);
  assert.ok(barsFor(PUSHDOWN).every((b) => b.kind === 'cable') && barsFor(PUSHDOWN).length >= 4);
  assert.deepEqual(barsFor(byId['triceps-pushdown-rope-attachment']), []);
  assert.deepEqual(barsFor(byId['ez-bar-curl']), []);
  assert.deepEqual(barsFor(byId['one-arm-lat-pulldown']), []);
  assert.deepEqual(barsFor(null), []);
  assert.deepEqual(barsFor(byId['plank']), []);
});

test('cleanBar: unknown, wrong-kind, standard and prototype-name values all mean "no bar"', () => {
  assert.equal(cleanBar(BENCH, 'fw-swiss'), 'fw-swiss');
  assert.equal(cleanBar(BENCH, 'fw-olympic'), null, 'the Olympic bar is the standard bucket');
  assert.equal(cleanBar(BENCH, 'cb-rope'), null);
  for (const bad of ['constructor', '__proto__', 'toString', '', 5, {}, [], null, undefined]) assert.equal(cleanBar(BENCH, bad), null);
  assert.equal(statKey('x', null), 'x');
  assert.equal(statKey('x', 'cb-rope'), 'x@cb-rope');
  assert.equal(entryKey({ exerciseId: BENCH.id, bar: 'nonsense' }, BENCH), BENCH.id);
});

test('records are per bar: a first set on a new bar is a first record, an old bar keeps its own best', () => {
  const a = workout([{ ex: BENCH, sets: [[100, 5]] }], T0);
  const b = workout([{ ex: BENCH, bar: 'fw-swiss', sets: [[60, 5]] }], T0 + DAY, a.workouts);
  assert.equal(b.workout.entries[0].sets[0].prFirst, true, 'first time on the Swiss bar');
  assert.equal(b.workout.entries[0].sets[0].prAllTime, false);
  const c = workout([{ ex: BENCH, sets: [[100, 5]] }], T0 + 2 * DAY, b.workouts);
  assert.equal(c.workout.entries[0].sets[0].prAllTime, false, 'the lighter Swiss set does not count against the standard bar');
  const d = workout([{ ex: BENCH, bar: 'fw-swiss', sets: [[70, 5]] }], T0 + 3 * DAY, c.workouts);
  assert.equal(d.workout.entries[0].sets[0].prAllTime, true, 'beats the earlier Swiss-bar set');
});

test('the rank does not change: bests per exercise are the best of all bars, and equal to doing it all on the standard bar', () => {
  const plain = workout([{ ex: BENCH, sets: [[100, 5]] }, { ex: byId['barbell-squat'], sets: [[120, 5]] }, { ex: byId['barbell-deadlift'], sets: [[140, 5]] }], T0);
  const split = workout([{ ex: BENCH, sets: [[100, 5]] }, { ex: byId['barbell-squat'], sets: [[120, 5]] }, { ex: byId['barbell-deadlift'], sets: [[140, 5]] }], T0);
  const first = split.workouts;
  const second = workout([{ ex: BENCH, bar: 'fw-swiss', sets: [[50, 5]] }], T0 + DAY, first); // a weaker new bar
  assert.equal(bestsFrom(second.workouts)[BENCH.id].rating, bestsFrom(plain.workouts)[BENCH.id].rating);
  const o1 = overallRating(ratingsOf(bestsFrom(plain.workouts)), byId, 0), o2 = overallRating(ratingsOf(bestsFrom(second.workouts)), byId, 0);
  assert.equal(o2.strength, o1.strength, 'a weaker bar never lowers the strength rank');
  assert.deepEqual(Object.keys(bestsFrom(second.workouts)).sort(), Object.keys(bestsFrom(plain.workouts)).sort(), 'no extra "exercises" appear in the rank');
});

test('a stronger bar can still raise the rank, like any heavier lift', () => {
  const a = workout([{ ex: BENCH, sets: [[80, 5]] }], T0);
  const b = workout([{ ex: BENCH, bar: 'fw-cambered', sets: [[100, 5]] }], T0 + DAY, a.workouts);
  assert.ok(bestsFrom(b.workouts)[BENCH.id].rating > bestsFrom(a.workouts)[BENCH.id].rating);
});

test('barBests keeps one best per exercise and bar; old workouts without a bar land on the exercise itself', () => {
  const a = workout([{ ex: BENCH, sets: [[100, 5]] }], T0);
  const b = workout([{ ex: BENCH, bar: 'fw-swiss', sets: [[60, 5]] }, { ex: PUSHDOWN, bar: 'cb-rope', sets: [[40, 10]] }], T0 + DAY, a.workouts);
  const all = barBests(b.workouts, byId);
  assert.deepEqual(Object.keys(all).sort(), [BENCH.id, `${BENCH.id}@fw-swiss`, `${PUSHDOWN.id}@cb-rope`].sort());
  assert.equal(all[BENCH.id].bar, null);
  assert.equal(all[`${BENCH.id}@fw-swiss`].bar, 'fw-swiss');
});

test('"last time" follows the bar; undefined means any bar, null means the standard one', () => {
  const a = workout([{ ex: BENCH, sets: [[100, 5]] }], T0);
  const b = workout([{ ex: BENCH, bar: 'fw-swiss', sets: [[60, 8]] }], T0 + DAY, a.workouts);
  const ws = b.workouts;
  assert.equal(W.previousPerformance(ws, BENCH.id)[0].weight, 60, 'any bar: the newest');
  assert.equal(W.previousPerformance(ws, BENCH.id, Infinity, null)[0].weight, 100);
  assert.equal(W.previousPerformance(ws, BENCH.id, Infinity, 'fw-swiss')[0].weight, 60);
  assert.deepEqual(W.previousPerformance(ws, BENCH.id, Infinity, 'fw-duffalo'), []);
});

test('a new draft remembers the last bar; repeat keeps it; replacing the exercise drops a bar that does not fit', () => {
  const b = workout([{ ex: BENCH, bar: 'fw-swiss', sets: [[60, 8]] }], T0);
  assert.equal(lastBarOf(b.workouts, BENCH), 'fw-swiss');
  const d = W.newWorkout({ now: T0 + DAY }); W.addEntry(d, BENCH);
  applyLastBars(d, b.workouts, byId);
  assert.equal(d.entries[0].bar, 'fw-swiss');
  const rep = W.repeatWorkout(b.workout);
  assert.equal(rep.entries[0].bar, 'fw-swiss');
  W.replaceExercise(d, d.entries[0].id, byId['barbell-squat']);
  assert.equal(d.entries[0].bar, undefined, 'the Swiss bar is not offered for a squat');
  W.setEntryBar(d, d.entries[0].id, byId['barbell-squat'], 'cb-rope');
  assert.equal(d.entries[0].bar, null, 'a rope on a squat is not a choice: it counts as the standard bar');
});

test('changing the bar of a posted workout and recalculating moves its records with it', () => {
  const a = workout([{ ex: BENCH, sets: [[100, 5]] }], T0);
  const b = workout([{ ex: BENCH, sets: [[100, 5]] }], T0 + DAY, a.workouts);
  assert.equal(b.workout.entries[0].sets[0].prAllTime, false);
  const edited = structuredClone(b.workouts);
  edited.find((w) => w.id === b.workout.id).entries[0].bar = 'fw-duffalo';
  const r = afterEdit(edited, byId);
  assert.equal(r.workouts.find((w) => w.id === b.workout.id).entries[0].sets[0].prFirst, true);
});

test('bar names come in both languages', () => {
  for (const b of BARS) { assert.ok(barName(b.id, 'en')); assert.ok(/[א-ת]/.test(barName(b.id, 'he'))); }
  assert.equal(barName('nonsense'), '');
});

test('how far the rank can move: one or two exercises 20% heavier on an easier bar stay under one division (20 points here)', () => {
  const lifts = [['barbell-bench-press-medium-grip', 90, 5], ['barbell-squat', 120, 5], ['barbell-deadlift', 150, 5], ['bent-over-barbell-row', 70, 8], ['barbell-shoulder-press', 55, 6], ['barbell-curl', 40, 8], ['triceps-pushdown', 45, 10], ['wide-grip-lat-pulldown', 65, 10], ['seated-cable-rows', 60, 10], ['romanian-deadlift', 100, 8], ['barbell-hip-thrust', 120, 8], ['standing-barbell-calf-raise', 80, 12]];
  const strength = (list) => overallRating(Object.fromEntries(list.map(([id, w, r]) => [id, ratingForSet(byId[id], { weight: w, reps: r }, 80, 'm')])), byId, 0).strength;
  const base = strength(lifts);
  const heavier = (ids, f) => lifts.map(([id, w, r]) => [id, ids.includes(id) ? w * f : w, r]);
  assert.ok(strength(heavier(['barbell-deadlift', 'barbell-squat'], 1.2)) - base < 20);
  assert.ok(strength(heavier(['barbell-deadlift'], 1.3)) - base < 10);
});

test('a bar with published numbers has its own threshold; every other set rates exactly as before', async () => {
  const { barFactor, ratedAs } = await import('../src/core/bars.mjs');
  const DEAD = byId['barbell-deadlift'], SQUAT = byId['barbell-squat'];
  assert.equal(barFactor(DEAD, 'fw-hex'), 1.07);
  assert.equal(barFactor(SQUAT, 'fw-safety'), 0.95);
  for (const [ex, bar] of [[DEAD, null], [DEAD, 'fw-swiss'], [BENCH, 'fw-swiss'], [BENCH, 'fw-cambered'], [byId['barbell-shrug'], 'fw-hex'], [SQUAT, 'fw-hex'], [PUSHDOWN, 'cb-rope'], [DEAD, 'constructor']]) assert.equal(barFactor(ex, bar), 1);
  assert.equal(ratedAs(DEAD, null), DEAD, 'no factor: the very same exercise object');
  assert.equal(ratedAs(DEAD, 'fw-hex').R, DEAD.R * 1.07);
  // 150 kg x 5 on the hex bar rates lower than on the straight bar; 7% more weight rates the same
  const a = workout([{ ex: DEAD, sets: [[150, 5]] }], T0);
  const hex = workout([{ ex: DEAD, bar: 'fw-hex', sets: [[150, 5]] }], T0 + DAY);
  const hex7 = workout([{ ex: DEAD, bar: 'fw-hex', sets: [[160.5, 5]] }], T0 + DAY);
  const r = (x) => x.workout.entries[0].sets[0].rating;
  assert.ok(r(hex) < r(a));
  assert.ok(Math.abs(r(hex7) - r(a)) <= 1, `${r(hex7)} vs ${r(a)}`);
  // the safety bar: 5% less weight rates the same on the squat
  const sq = workout([{ ex: SQUAT, sets: [[120, 5]] }], T0), sb = workout([{ ex: SQUAT, bar: 'fw-safety', sets: [[114, 5]] }], T0);
  assert.ok(Math.abs(r(sq) - r(sb)) <= 1);
  // a set with no bar is rated the same as in the app before this feature (here: the known 563 for 100 x 5 bench at 80 kg)
  assert.equal(r(workout([{ ex: BENCH, sets: [[100, 5]] }], T0)), 563);
});

test('"what do I need" on the hex bar asks for 7% more weight than on the straight bar for the same rank', async () => {
  const { nextTargets } = await import('../src/core/views.mjs');
  const { ratedAs } = await import('../src/core/bars.mjs');
  const DEAD = byId['barbell-deadlift'];
  const std = nextTargets(DEAD, 500, 80, 'm', 5), hex = nextTargets(ratedAs(DEAD, 'fw-hex'), 500, 80, 'm', 5);
  const f = (x) => (x.division ?? x.tier).load;
  assert.ok(Math.abs(f(hex) / f(std) - 1.07) < 0.01, `${f(hex)} vs ${f(std)}`);
  assert.deepEqual(nextTargets(ratedAs(DEAD, null), 500, 80, 'm', 5), std);
});

test('two bars in one workout: the same exercise added twice, each entry with its own bar and its own records', () => {
  const w = W.newWorkout({ now: T0 });
  const e1 = W.addEntry(w, BENCH, { sets: 0 }), e2 = W.addEntry(w, BENCH, { sets: 0 });
  W.setEntryBar(w, e2.id, BENCH, 'fw-swiss');
  let t = T0;
  for (const [e, kg] of [[e1, 100], [e2, 70]]) { const s = W.addSet(w, e.id); Object.assign(s, { weight: kg, reps: 5 }); completeSet({ workout: w, entryId: e.id, idx: s.idx, now: (t += 1000), bodyweightKg: 80, sex: 'm', workouts: [], byId }); }
  const r = postWorkout({ draft: w, workouts: [], now: t + 1000, byId });
  assert.equal(r.workout.entries.length, 2);
  assert.ok(r.workout.entries.every((e) => e.sets[0].prFirst));
  assert.deepEqual(Object.keys(barBests(r.workouts, byId)).sort(), [BENCH.id, `${BENCH.id}@fw-swiss`].sort());
});

import * as R from '../src/core/routines.mjs';

test('saved workout: a bar is chosen when building it, opens in the workout, and a change during the workout is saved back', () => {
  const r = R.newRoutine({ name: 'Arms' });
  R.addToRoutine(r, [PUSHDOWN]);
  const e = r.entries[0];
  assert.equal(e.bar, undefined, 'new entries are "as last time"');
  R.updateEntry(r, e.id, { weight: 40 });
  assert.equal(R.setRoutineBar(r, e.id, PUSHDOWN, 'cb-rope'), true);
  assert.equal(e.bar, 'cb-rope'); assert.equal(e.weight, null, 'the planned weight belonged to the old bar');
  assert.equal(R.setRoutineBar(r, e.id, PUSHDOWN, 'cb-rope'), false);
  assert.equal(R.setRoutineBar(r, e.id, PUSHDOWN, 'fw-swiss'), true, 'a bar that does not fit counts as the standard choice');
  assert.equal(e.bar, null);
  R.setRoutineBar(r, e.id, PUSHDOWN, 'cb-rope');
  // start: the draft opens with the saved bar, and "last time" is asked for that bar
  const asked = [];
  const draft = R.draftFromEntries(r.entries, { previous: (id, bar) => { asked.push(bar); return []; } });
  assert.deepEqual(asked, ['cb-rope']);
  assert.equal(draft.entries[0].bar, 'cb-rope');
  // mid-workout: switch to the straight bar and tick a set
  W.setEntryBar(draft, draft.entries[0].id, PUSHDOWN, 'cb-straight');
  const s = draft.entries[0].sets[0]; Object.assign(s, { weight: 35, reps: 10 });
  completeSet({ workout: draft, entryId: draft.entries[0].id, idx: 0, now: T0, bodyweightKg: 80, sex: 'm', workouts: [], byId });
  R.updateEntry(r, e.id, { weight: 30 });
  assert.deepEqual(R.bumpPlannedWeights(r, draft), [], 'a weight lifted with another bar does not raise the rope entry');
  const ch = R.syncRoutineBars(r, draft, byId);
  assert.deepEqual(ch, [{ exerciseId: PUSHDOWN.id, from: 'cb-rope', to: 'cb-straight' }]);
  assert.equal(r.entries[0].bar, 'cb-straight'); assert.equal(r.entries[0].weight, null);
  assert.deepEqual(R.syncRoutineBars(r, draft, byId), [], 'nothing more to save');
});

test('saved workout: "as last time" stays as it is, a bar nobody used is not saved, same bar still raises the weight', () => {
  const r = R.newRoutine(); R.addToRoutine(r, [PUSHDOWN, BENCH]);
  R.updateEntry(r, r.entries[0].id, { weight: 30 });
  const draft = R.draftFromEntries(r.entries, {});
  W.setEntryBar(draft, draft.entries[0].id, PUSHDOWN, 'cb-rope');
  Object.assign(draft.entries[0].sets[0], { weight: 40, reps: 10, done: true });
  assert.equal(R.bumpPlannedWeights(r, draft).length, 1, 'no bar of its own: it matches whatever bar was used');
  assert.deepEqual(R.syncRoutineBars(r, draft, byId), []);
  assert.equal(r.entries[0].bar, undefined);
  // bar chosen in the saved workout but the exercise was not done: unchanged
  R.setRoutineBar(r, r.entries[1].id, BENCH, 'fw-swiss');
  W.setEntryBar(draft, draft.entries[1].id, BENCH, 'fw-duffalo');
  assert.deepEqual(R.syncRoutineBars(r, draft, byId), []);
  // two entries of one exercise with two bars each find their own
  R.addToRoutine(r, [BENCH]); R.setRoutineBar(r, r.entries[2].id, BENCH, 'fw-cambered');
  const d2 = R.draftFromEntries(r.entries.slice(1), {});
  for (const e of d2.entries) Object.assign(e.sets[0], { weight: 50, reps: 5, done: true });
  assert.deepEqual(R.syncRoutineBars(r, d2, byId), []);
  assert.deepEqual(d2.entries.map((e) => e.bar), ['fw-swiss', 'fw-cambered']);
});

test('a draft from a saved workout: wrong bars are dropped, "standard" is kept, missing ones take the last bar used', () => {
  const b = workout([{ ex: BENCH, bar: 'fw-swiss', sets: [[60, 8]] }], T0);
  const d = W.newWorkout({ now: T0 + DAY });
  d.entries.push({ id: 'a', exerciseId: BENCH.id, bar: null, sets: [] }, { id: 'b', exerciseId: BENCH.id, bar: 'cb-rope', sets: [] }, { id: 'c', exerciseId: BENCH.id, sets: [] }, { id: 'd', exerciseId: byId['plank'].id, bar: 'fw-swiss', sets: [] });
  applyLastBars(d, b.workouts, byId);
  assert.deepEqual(d.entries.map((e) => e.bar), [null, 'fw-swiss', 'fw-swiss', undefined]);
});

test('a weight lifted with one bar never raises a saved exercise set to another bar (weight follows the exercise, per bar)', async () => {
  const R = await import('../src/core/routines.mjs');
  const mk = (bar) => ({ id: 'r' + String(bar), name: 'x', updatedMs: 1, entries: [{ exerciseId: 'cable-triceps-pushdown', sets: 3, repsMin: 8, repsMax: 12, restSec: 90, weight: 20, ...(bar === undefined ? {} : { bar }) }] });
  const rope = mk('cb-rope'), vbar = mk('cb-v-triceps'), std = mk(null), last = mk(undefined);
  const done = (w) => ({ type: 'normal', done: true, weight: w, reps: 10 });
  const workout = { routineId: null, entries: [{ exerciseId: 'cable-triceps-pushdown', bar: 'cb-rope', sets: [done(30)] }] };
  const out = R.bumpAllPlannedWeights([rope, vbar, std, last], workout, { now: 5 });
  const hit = out.map((d) => d.routine.id).sort();
  assert.deepEqual(hit, ['rcb-rope', 'rundefined'].sort()); // only the rope entry and the "as last time" entry rise
  assert.equal(rope.entries[0].weight, 30);
  assert.equal(vbar.entries[0].weight, 20); // other bar untouched
  assert.equal(std.entries[0].weight, 20);  // standard bar untouched
});

test('every bar has its picture, small enough to keep on the phone', async () => {
  const { statSync } = await import('node:fs');
  for (const b of BARS) assert.ok(statSync(new URL(`../assets/bars/${b.id}.webp`, import.meta.url)).size < 40 * 1024, b.id);
});
