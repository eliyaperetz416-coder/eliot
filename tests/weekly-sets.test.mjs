import test from 'node:test';
import assert from 'node:assert/strict';
import { weeklySetsByMuscle, rangeKeys, setsLevel, setsColor, formatSets, SETS_COLORS, SETS_LOW, SETS_HIGH } from '../src/core/weekly-sets.mjs';
import { byId } from './helpers.mjs';

const ids = ['chest', 'front-deltoids', 'triceps', 'biceps', 'upper-back', 'adductor', 'abductors', 'calves', 'left-soleus', 'right-soleus'];
const set = (done = true, type = 'normal') => ({ idx: 0, type, weight: 60, reps: 8, done });
const wk = (dateKey, entries) => ({ id: dateKey, dateKey, startedMs: Date.parse(`${dateKey}T10:00:00Z`), endedMs: Date.parse(`${dateKey}T11:00:00Z`), entries });
const ent = (exerciseId, sets) => ({ id: exerciseId, exerciseId, sets });

test('rangeKeys: last 7 days ends today; calendar week follows the first day of the week', () => {
  assert.deepEqual(rangeKeys('2026-12-16', 'last7'), ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16']);
  assert.equal(rangeKeys('2026-12-16', 'week', 0)[0], '2026-12-13', 'Sunday first (Hebrew)');
  assert.equal(rangeKeys('2026-12-16', 'week', 1)[0], '2026-12-14', 'Monday first (English)');
});

test('main muscle counts 1 per set, a helper counts half; warm-ups and unfinished sets never count', () => {
  const bench = byId['barbell-bench-press-medium-grip']; // chest primary; front-deltoids + triceps secondary
  const w = wk('2026-12-15', [ent(bench.id, [set(), set(), set(), set(true, 'warmup'), set(false)])]);
  const r = weeklySetsByMuscle([w], byId, rangeKeys('2026-12-16'), ids);
  assert.equal(r.chest, 3);
  assert.equal(r['front-deltoids'], 1.5);
  assert.equal(r.triceps, 1.5);
  assert.equal(r.biceps, 0);
});

test('only workouts inside the period count; the muscle ids you pass are the only ones returned', () => {
  const bench = byId['barbell-bench-press-medium-grip'];
  const old = wk('2026-12-01', [ent(bench.id, [set(), set()])]);
  const now = wk('2026-12-16', [ent(bench.id, [set()])]);
  const r = weeklySetsByMuscle([old, now], byId, rangeKeys('2026-12-16'), ['chest']);
  assert.deepEqual(r, { chest: 1 });
});

test('a muscle that is both main and helper in one exercise is counted once as main; unknown exercises and broken sets are skipped', () => {
  const w = wk('2026-12-16', [ent('no-such-exercise', [set()]), { id: 'x', exerciseId: byId['barbell-bench-press-medium-grip'].id, sets: [null, set()] }]);
  assert.equal(weeklySetsByMuscle([w], byId, rangeKeys('2026-12-16'), ['chest']).chest, 1);
  assert.deepEqual(weeklySetsByMuscle(null, byId, [], ['chest']), { chest: 0 });
});

test('levels and colours: grey under 4, then two shades; half sets show as .5', () => {
  assert.deepEqual([0, 1.5, 3.5, 4, 9.5, 10, 25].map(setsLevel), ['none', 'low', 'low', 'mid', 'mid', 'high', 'high']);
  assert.equal(setsColor(0), SETS_COLORS.none);
  assert.equal(setsColor(7), SETS_COLORS.mid);
  assert.equal(SETS_LOW, 4); assert.equal(SETS_HIGH, 10);
  assert.equal(formatSets(7.5), '7.5'); assert.equal(formatSets(8), '8'); assert.equal(formatSets(7.25), '7.5');
});
