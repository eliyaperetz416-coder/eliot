import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseWhen, parseDuration, detectFormat, readHistory, matchExercise, matchAll, buildWorkouts, LB_TO_KG, MAX_WORKOUTS, MAX_BYTES } from '../src/core/import-history.mjs';
import { recalcAll, bestsFrom } from '../src/core/post.mjs';
import { exercises, byId } from './helpers.mjs';

const STRONG = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE
2024-03-05 18:30:12,"Push, day A",1h 5m,Bench Press (Barbell),1,100,5,0,0,,,
2024-03-05 18:30:12,"Push, day A",1h 5m,Bench Press (Barbell),2,100,5,0,0,,,
2024-03-05 18:30:12,"Push, day A",1h 5m,Overhead Press (Barbell),1,60,8,0,0,,,
2024-03-05 18:30:12,"Push, day A",1h 5m,Kettlebell Swing,1,24,15,0,0,,,
2024-03-07 07:00:00,Legs,45m,Squat (Barbell),1,140,5,0,0,,,
`;
const HEVY = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"
"Pull","5 Mar 2024, 18:00","5 Mar 2024, 19:00","","Lat Pulldown (Cable)","","",0,"warmup",30,10,,,
"Pull","5 Mar 2024, 18:00","5 Mar 2024, 19:00","","Lat Pulldown (Cable)","","",1,"normal",60,8,,,
"Pull","5 Mar 2024, 18:00","5 Mar 2024, 19:00","","Pull Up","","",0,"normal",0,10,,,
`;

test('csv: quotes, commas inside quotes, line breaks, doubled quotes, BOM and other separators', () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, y","say ""hi""\nthere"\n'), [['a', 'b'], ['x, y', 'say "hi"\nthere']]);
  assert.deepEqual(parseCsv('a;b;c\n1;2;3'), [['a', 'b', 'c'], ['1', '2', '3']]);
  assert.deepEqual(parseCsv(''), [[]].slice(1));
});

test('dates and durations of both apps; bad or impossible ones are refused', () => {
  const ms = parseWhen('2024-03-05 18:30:12'); assert.equal(new Date(ms).getHours(), 18);
  assert.equal(new Date(parseWhen('5 Mar 2024, 07:05')).getMonth(), 2);
  for (const bad of ['', 'yesterday', '2024-13-01', '2024-02-31 10:00', '1999-01-01 10:00', '2099-01-01', null]) assert.equal(parseWhen(bad), null, String(bad));
  assert.equal(parseDuration('1h 5m'), 3900); assert.equal(parseDuration('45m'), 2700); assert.equal(parseDuration('90'), 90); assert.equal(parseDuration('soon'), 0);
});

test('the format is recognised; the weight unit is read from the header when it says so', () => {
  assert.equal(readHistory(STRONG).source, 'strong'); assert.equal(readHistory(STRONG).unit, null, 'Strong does not say: ask');
  assert.equal(readHistory(HEVY).source, 'hevy'); assert.equal(readHistory(HEVY).unit, 'kg');
  assert.equal(readHistory(HEVY.replace('weight_kg', 'weight_lbs')).unit, 'lb');
  assert.deepEqual(readHistory('a,b\n1,2'), { error: 'format' });
  assert.deepEqual(readHistory('x'.repeat(MAX_BYTES + 1)), { error: 'size' });
  assert.deepEqual(readHistory(null), { error: 'size' });
  assert.equal(detectFormat(['foo']), null);
});

test('the exercises people do most are found; unknown gear is left out, never guessed', () => {
  const f = (n) => matchExercise(n, exercises, byId)?.id ?? null;
  assert.equal(f('Bench Press (Barbell)'), 'barbell-bench-press-medium-grip');
  assert.equal(f('Squat (Barbell)'), 'barbell-squat');
  assert.equal(f('Deadlift (Barbell)'), 'barbell-deadlift');
  assert.equal(f('Overhead Press (Barbell)'), 'barbell-shoulder-press');
  assert.equal(f('Lat Pulldown (Cable)'), 'wide-grip-lat-pulldown');
  assert.equal(f('Pull Up'), 'pullups');
  assert.equal(f('Bicep Curl (Dumbbell)'), 'dumbbell-bicep-curl');
  assert.equal(f('Face Pull (Cable)'), 'face-pull');
  assert.equal(f('Kettlebell Swing'), null);
  assert.equal(f('Kettlebell Swing (Kettlebell)'), null);
  assert.equal(f('Totally Made Up Move (Barbell)'), null);
  assert.equal(f(''), null);
  assert.equal(f('<script>alert(1)</script>'), null);
});

test('a Strong file becomes workouts: lb are converted, unknown exercises skipped and listed, the same file twice adds nothing', () => {
  const r = readHistory(STRONG);
  assert.equal(r.groups.length, 2);
  const matches = matchAll(r.groups.flatMap((g) => g.sets.map((s) => s.exercise)), exercises);
  const b = buildWorkouts(r.groups, matches, byId, { unit: 'lb', bodyweightAt: () => 80 });
  assert.equal(b.workouts.length, 2);
  assert.equal(b.workouts[0].entries[0].exerciseId, 'barbell-bench-press-medium-grip');
  assert.equal(b.workouts[0].entries[0].sets[0].weight, Math.round(100 * LB_TO_KG * 100) / 100);
  assert.deepEqual(b.unmatched, [{ name: 'Kettlebell Swing', sets: 1 }]);
  assert.equal(b.sets, 4); assert.equal(b.skippedSets, 1);
  assert.equal(b.workouts[0].dateKey, '2024-03-05');
  assert.equal(b.workouts[0].endedMs - b.workouts[0].startedMs, 3900 * 1000);
  const again = buildWorkouts(r.groups, matches, byId, { skipIds: new Set(b.workouts.map((w) => w.id)) });
  assert.equal(again.workouts.length, 0);
  assert.notEqual(b.workouts[0].id, b.workouts[1].id);
});

test('imported workouts rate like any other: ranks, bests and PR flags come out of the app\'s own recalculation, in time order', () => {
  const r = readHistory(STRONG);
  const matches = matchAll(r.groups.flatMap((g) => g.sets.map((s) => s.exercise)), exercises);
  const { workouts } = buildWorkouts(r.groups, matches, byId, { unit: 'kg', bodyweightAt: () => 80 });
  const all = recalcAll(workouts, byId);
  const bests = bestsFrom(all);
  assert.ok(bests['barbell-bench-press-medium-grip'].rating > 0, 'bench is rated');
  assert.ok(bests['barbell-squat'].rating > 0);
  assert.equal(all[0].entries[0].sets[0].prFirst, true, 'the first ever set is a first record');
  assert.ok(all[0].stats.workingSets >= 2);
});

test('Hevy: warm-up sets stay warm-ups; bodyweight pull-ups import with zero added weight', () => {
  const r = readHistory(HEVY);
  const matches = matchAll(r.groups.flatMap((g) => g.sets.map((s) => s.exercise)), exercises);
  const { workouts } = buildWorkouts(r.groups, matches, byId, { bodyweightAt: () => 80 });
  const lat = workouts[0].entries.find((e) => e.exerciseId === 'wide-grip-lat-pulldown');
  assert.deepEqual(lat.sets.map((s) => s.type), ['warmup', 'normal']);
  const pu = workouts[0].entries.find((e) => e.exerciseId === 'pullups');
  assert.equal(pu.sets[0].weight, 0);
  assert.equal(new Date(workouts[0].endedMs).getHours(), 19);
});

test('hostile files: impossible numbers, huge counts, odd text and hidden characters are dropped, not trusted', () => {
  const evil = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps
2024-03-05 18:30:00,"Push‮​ <b>x</b>",1h,Bench Press (Barbell),1,1e17,5
2024-03-05 18:30:00,"Push‮​ <b>x</b>",1h,Bench Press (Barbell),2,100,99999999
2024-03-05 18:30:00,"Push‮​ <b>x</b>",1h,Bench Press (Barbell),3,-5,5
2024-03-05 18:30:00,"Push‮​ <b>x</b>",1h,Bench Press (Barbell),4,100,5
not a date,Push,1h,Bench Press (Barbell),5,100,5
2024-03-05 18:30:00,Push,1h,,6,100,5`;
  const r = readHistory(evil);
  assert.equal(r.badRows, 2);
  const matches = matchAll(r.groups.flatMap((g) => g.sets.map((s) => s.exercise)), exercises);
  const b = buildWorkouts(r.groups, matches, byId);
  assert.equal(b.sets, 1, 'only the one sane set is kept');
  assert.equal(b.workouts[0].name.includes('‮'), false); assert.equal(b.workouts[0].name.includes('​'), false);
  const many = ['Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps'];
  for (let i = 0; i < MAX_WORKOUTS + 50; i++) many.push(`${2000 + (i % 25)}-01-${String(1 + (i % 28)).padStart(2, '0')} 0${i % 10}:${String(i % 60).padStart(2, '0')}:00,W${i},1h,Squat (Barbell),1,100,5`);
  const rr = readHistory(many.join('\n'));
  const mm = matchAll(rr.groups.flatMap((g) => g.sets.map((s) => s.exercise)), exercises);
  const bb = buildWorkouts(rr.groups, mm, byId);
  assert.ok(bb.workouts.length <= MAX_WORKOUTS, 'capped');
});
