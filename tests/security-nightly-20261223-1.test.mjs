import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { tooManyValues, unpackData, canPack } from '../src/core/sync.mjs';
import { validData, depthOk, planOk, repairPlan } from '../src/core/backup.mjs';
import { repeatWorkout, clampWorkout } from '../src/core/workout.mjs';

const nest = (n) => '{"a":'.repeat(n) + '1' + '}'.repeat(n);
const nestArr = (n) => '['.repeat(n) + ']'.repeat(n);

test('tooManyValues refuses nesting above 32 and ignores brackets inside strings', () => {
  assert.equal(tooManyValues(nest(20000)), true);
  assert.equal(tooManyValues(nestArr(33)), true);
  assert.equal(tooManyValues(nest(32)), false);
  assert.equal(tooManyValues(JSON.stringify({ a: '{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{{', b: 'a\\"{{{' })), false);
});

test('unpackData refuses a packed copy that nests 20,000 levels', async () => {
  if (!canPack()) return;
  const text = `{"workouts":[],"game":${nest(20000)}}`;
  const z = zlib.gzipSync(text).toString('base64');
  await assert.rejects(unpackData({ packed: 'gzip-b64-1', workouts: 'packed', bytes: text.length, z }), /too_big_unpacked/);
});

test('validData refuses deep nesting in every free-form part, accepts real shapes', () => {
  for (const k of ['game', 'schedule', 'profile', 'model', 'notes', 'settings']) {
    const d = { workouts: [], [k]: JSON.parse(nest(40)) };
    assert.equal(validData(d), false, k);
  }
  assert.equal(validData({ workouts: [], game: JSON.parse(nest(8)), schedule: { mon: [{ a: { b: 1 } }] } }), true);
  assert.equal(depthOk(JSON.parse(nest(500))), false);
  assert.equal(depthOk(JSON.parse(nestArr(11))), true);
});

test('a plan needs warnings; repairPlan fills them', () => {
  const p = { id: 'p1', name: 'x', days: [{ entries: [] }], done: [] };
  assert.equal(planOk(p), true); // an older plan without warnings still opens (plans.js reads plan.warnings?.length)
  const r = repairPlan(p);
  assert.deepEqual(r.warnings, []);
  assert.equal(planOk(r), true);
  assert.equal(planOk({ ...r, warnings: 5 }), false);
  assert.deepEqual(repairPlan({ ...p, warnings: ['a', 5, 'b'] }).warnings, ['a', 'b']);
});

test('entry.bar must be a short text', () => {
  const w = (bar) => ({ workouts: [{ id: 'a', startedMs: 1, entries: [{ id: 'e', exerciseId: 'x', bar, sets: [] }] }] });
  assert.equal(validData(w(undefined)), true);
  assert.equal(validData(w('fw-hex')), true);
  assert.equal(validData(w({})), false);
  assert.equal(validData(w(5)), false);
  assert.equal(validData(w('x'.repeat(41))), false);
  const junk = { id: 'a', startedMs: 1, entries: [{ id: 'e', exerciseId: 'x', bar: { a: 1 }, sets: [] }] };
  assert.equal(clampWorkout(junk), true);
  assert.equal('bar' in junk.entries[0], false);
});

test('repeatWorkout never copies a junk bar', () => {
  const src = { name: 'n', entries: [{ exerciseId: 'x', bar: { a: 1 }, sets: [] }, { exerciseId: 'y', bar: 'x'.repeat(500), sets: [] }, { exerciseId: 'z', bar: 'fw-hex', sets: [] }] };
  const w = repeatWorkout(src);
  assert.equal('bar' in w.entries[0], false);
  assert.equal('bar' in w.entries[1], false);
  assert.equal(w.entries[2].bar, 'fw-hex');
  const w2 = repeatWorkout(src, { byId: { z: { type: 'weight' } } });
  assert.equal('bar' in w2.entries[2], false); // not a bar that fits this exercise
});
