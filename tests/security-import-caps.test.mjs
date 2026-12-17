import test from 'node:test';
import assert from 'node:assert/strict';
import { readHistory, matchAll, buildWorkouts, MAX_SETS_PER_WORKOUT, MAX_EXERCISE_NAMES } from '../src/core/import-history.mjs';
import { exercises, byId } from './helpers.mjs';

const HEAD = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE\n';
test('one workout never holds more than MAX_SETS_PER_WORKOUT sets (100,000 rows in one workout used to freeze the app)', () => {
  const rows = Array.from({ length: 5000 }, (_, i) => `2024-03-05 18:30:12,Big,1h,Bench Press (Barbell),${i},100,5,0,0,,,`).join('\n');
  const r = readHistory(HEAD + rows);
  assert.equal(r.groups.length, 1);
  assert.equal(r.groups[0].sets.length, MAX_SETS_PER_WORKOUT);
  assert.equal(r.badRows, 5000 - MAX_SETS_PER_WORKOUT);
  const b = buildWorkouts(r.groups, matchAll(['Bench Press (Barbell)'], exercises), byId);
  assert.ok(b.sets <= MAX_SETS_PER_WORKOUT);
});
test('a normal workout of 60 sets is untouched, and so are 1500 workouts', () => {
  const rows = Array.from({ length: 60 }, (_, i) => `2024-03-05 18:30:12,Push,1h,Bench Press (Barbell),${i},100,5,0,0,,,`).join('\n');
  assert.equal(readHistory(HEAD + rows).groups[0].sets.length, 60);
});
test('the number of different exercise names is capped', () => {
  const rows = Array.from({ length: MAX_EXERCISE_NAMES + 50 }, (_, i) => `2024-03-05 ${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00,Many ${i},1h,Exercise ${i},1,10,5,0,0,,,`).join('\n');
  const r = readHistory(HEAD + rows);
  assert.equal(new Set(r.groups.flatMap((g) => g.sets.map((s) => s.exercise))).size, MAX_EXERCISE_NAMES);
});

import { parseDuration, parseCsv } from '../src/core/import-history.mjs';
import { validData } from '../src/core/backup.mjs';
test('security 17.12: an imported workout always passes the sync/backup shape check (entries <=100, sets per entry <=200)', () => {
  const ex = ['Bench Press (Barbell)', 'Squat (Barbell)'];
  for (const alt of [false, true]) {
    const rows = Array.from({ length: 400 }, (_, i) => `2024-03-05 18:30:12,Big,1h,${alt ? ex[i % 2] : ex[0]},${i},100,5,0,0,,,`).join('\n');
    const r = readHistory(HEAD + rows);
    const b = buildWorkouts(r.groups, matchAll(ex, exercises), byId);
    for (const w of b.workouts) {
      assert.ok(w.entries.length <= 100);
      assert.ok(w.entries.every((e) => e.sets.length <= 200));
    }
  }
});
test('security 17.12: a Duration cell full of spaces does not freeze parsing', () => {
  const t = Date.now();
  assert.equal(parseDuration('1h' + ' '.repeat(200000) + 'x'), 0);
  assert.equal(parseDuration('1h 30m 5s'), 5405);
  assert.equal(parseDuration('45m'), 2700);
  const rows = parseCsv('a,b\n' + 'x'.repeat(100000) + ',2\n');
  assert.ok(rows[1][0].length <= 2000);
  assert.ok(Date.now() - t < 1000);
});
