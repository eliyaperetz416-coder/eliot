import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateSeconds, estimateMinutes, personalFactor, workoutText, BUSY_WAIT, SETUP_SEC, FACTOR_MAX, FACTOR_MIN } from '../src/core/estimate.mjs';

const byId = {
  bench: { id: 'bench', nameEn: 'Bench Press', nameHe: 'בנץ׳', equipment: 'barbell', type: 'weight' },
  db: { id: 'db', nameEn: 'DB Curl', nameHe: 'כפיפה', equipment: 'dumbbell', type: 'weight' },
  push: { id: 'push', nameEn: 'Push-ups', nameHe: 'שכיבות', equipment: 'bodyweight', type: 'weight' },
  plank: { id: 'plank', nameEn: 'Plank', nameHe: 'פלאנק', equipment: 'bodyweight', type: 'time' },
};
const plan = [
  { exerciseId: 'bench', sets: 3, repsMin: 8, repsMax: 12, restSec: 120, warmups: [{ weight: null, reps: 10 }, { weight: null, reps: 6 }] },
  { exerciseId: 'db', sets: 3, repsMin: 10, repsMax: 10, restSec: 60 },
  { exerciseId: 'push', sets: 2, repsMin: 15, repsMax: 15, restSec: 60 },
];

test('estimate: sets, rests, warm-ups, setup and waiting for shared kit', () => {
  const quiet = estimateSeconds(plan, { byId, busy: 'quiet' });
  // bench: 90 setup + 2 warm-ups x 105 + 3 x 30 s + 2 x 120 rest = 630; curl: 90 + 3 x 30 + 2 x 60 = 300; push-ups: 90 + 2 x 45 + 60 = 240
  assert.equal(quiet, 630 + 300 + 240);
  const busy = estimateSeconds(plan, { byId, busy: 'busy' });
  assert.equal(busy - quiet, BUSY_WAIT.busy * 1 + BUSY_WAIT.busy * 0.5, 'a bar waits fully, dumbbells half, bodyweight not at all');
  assert.ok(estimateSeconds(plan, { byId }) > quiet, 'normal is the default and adds some waiting');
  assert.equal(estimateMinutes([], { byId }), null);
  assert.equal(estimateMinutes([{ exerciseId: 'push', sets: 1, repsMin: 5, repsMax: 5, restSec: 60 }], { byId, busy: 'quiet' }), 10, 'never under 10 minutes');
  assert.equal(estimateMinutes(plan, { byId, busy: 'quiet' }) % 5, 0);
});

test('estimate works on live / posted workouts too (sets as an array, warm-ups by type) and timed exercises', () => {
  const live = [{ exerciseId: 'bench', restSec: 120, sets: [{ type: 'warmup', reps: 10 }, { type: 'normal', reps: 8 }, { type: 'normal', reps: 8 }] },
    { exerciseId: 'plank', restSec: 60, sets: [{ type: 'normal', reps: 60 }, { type: 'normal', reps: 60 }] }];
  assert.equal(estimateSeconds(live, { byId, busy: 'quiet' }), (SETUP_SEC + 105 + 2 * 24 + 120) + (SETUP_SEC + 2 * 60 + 60));
});

test('personal factor: median of your real workouts, needs 3, clamped, ignores WODs and forgotten finishes', () => {
  const est = estimateSeconds(plan, { byId, busy: 'normal' });
  const w = (i, ratio) => ({ id: `w${i}`, startedMs: i * 1e7, endedMs: i * 1e7 + est * ratio * 1000, entries: plan });
  assert.equal(personalFactor([w(1, 1.3), w(2, 1.3)], { byId }), 1, 'two workouts are not enough');
  assert.equal(personalFactor([w(1, 1.2), w(2, 1.3), w(3, 1.4)], { byId }), 1.3);
  assert.equal(personalFactor([w(1, 3), w(2, 3), w(3, 3)], { byId }), FACTOR_MAX);
  assert.equal(personalFactor([w(1, 0.75), w(2, 0.5), w(3, 0.6)].map((x) => x), { byId }) >= FACTOR_MIN, true);
  const wod = { ...w(4, 1.3), wod: { id: 'fran' } };
  const forgot = { ...w(5, 1), endedMs: 5 * 1e7 + 6 * 3600 * 1000 };
  assert.equal(personalFactor([w(1, 1.2), w(2, 1.3), wod, forgot], { byId }), 1, 'WOD and a 6-hour "workout" do not count');
  assert.equal(estimateMinutes(plan, { byId, factor: 1.5 }) > estimateMinutes(plan, { byId }), true);
});

test('workout text: one line per exercise with sets x reps and the heaviest weight, warm-ups left out', () => {
  const txt = workoutText('Push day', [{ ...plan[0], weight: 80 }, plan[1]], { byId, name: (ex) => ex.nameEn, minutes: 45 });
  assert.equal(txt, 'Push day (~45 min)\n1. Bench Press — 3 × 8-12 · 80 kg\n2. DB Curl — 3 × 10');
  const live = workoutText('Today', [{ exerciseId: 'bench', target: { repsMin: 5, repsMax: 5 }, sets: [{ type: 'warmup', weight: 40, reps: 10 }, { type: 'normal', weight: 100, reps: 5 }, { type: 'normal', weight: 102.5, reps: 5 }] },
    { exerciseId: 'plank', sets: [{ type: 'normal', reps: 60 }] }], { byId, name: (ex) => ex.nameHe, kg: 'ק״ג', setsWord: 'סטים' });
  assert.equal(live, 'Today\n1. בנץ׳ — 2 × 5 · 102.5 ק״ג\n2. פלאנק — 1 סטים');
});
