// Slim sync (v1.55, performance): the account copy leaves out what the app works out again, and nothing is lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { slimForSync, hasSlim, COMPUTED_SET_FIELDS, stableStringify } from '../src/core/sync.mjs';
import { recalcAll } from '../src/core/post.mjs';
import { session, byId, DAY } from './helpers.mjs';

const T0 = 1_750_000_000_000;
function history() {
  let ws = [];
  ws = session([['bench', 80, 5], ['bench', 80, 5], ['squat', 100, 5], ['curl', 30, 10, 'warmup']], ws, T0);
  ws = session([['bench', 85, 5], ['squat', 110, 3], ['dead', 140, 5], ['plank', 0, 60]], ws, T0 + 3 * DAY);
  ws = session([['bench', 90, 3], ['bench', 70, 8], ['squat', 105, 5]], ws, T0 + 8 * DAY);
  return ws;
}

test('the upload leaves out the computed numbers, keeps everything else, and never changes the phone copy', () => {
  const ws = history();
  const data = { profile: { name: 'x' }, workouts: ws, routines: [] };
  const before = stableStringify(data);
  const slim = slimForSync(data);
  assert.equal(stableStringify(data), before, 'input untouched');
  assert.ok(hasSlim(slim.workouts) && !hasSlim(ws));
  for (const w of slim.workouts) for (const e of w.entries) for (const s of e.sets) {
    for (const k of COMPUTED_SET_FIELDS) assert.ok(!(k in s), k);
    assert.ok(!('touched' in s));
    for (const k of ['idx', 'type', 'weight', 'reps', 'done', 'doneAt', 'bwAtSet']) assert.ok(k in s, `keeps ${k}`);
  }
  assert.deepEqual(slim.workouts.map((w) => w.stats), ws.map((w) => w.stats), 'stats stay');
  assert.ok(JSON.stringify(slim).length < JSON.stringify(data).length * 0.85, 'noticeably smaller');
  assert.equal(slimForSync(null), null);
  assert.deepEqual(slimForSync({ workouts: [{ id: 'wod', startedMs: 1, entries: [] }] }).workouts[0], { id: 'wod', startedMs: 1, entries: [], slim: 1 });
});

test('working the slim copy out again gives back the same ratings, records and totals', () => {
  const ws = history();
  const slim = structuredClone(slimForSync({ workouts: ws }).workouts);
  const back = recalcAll(slim, byId);
  for (const w of back) delete w.slim;
  const strip = (list) => list.map((w) => ({ ...w, entries: w.entries.map((e) => ({ ...e, sets: e.sets.map(({ touched, ...s }) => s) })) }));
  assert.equal(stableStringify(strip(back)), stableStringify(strip(ws)));
});
