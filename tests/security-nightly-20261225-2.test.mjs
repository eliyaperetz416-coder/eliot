// Security nightly 2026-12-25 (2): values like {"toString":1,"valueOf":1} must never throw, so the app always opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildBackup, validateBackup, repairWorkout, summarize } from '../src/core/backup.mjs';
import { migrateWorkout, stripCoercers } from '../src/core/draft.mjs';
import { rankBonus } from '../src/core/bonus.mjs';
import { bestsFrom } from '../src/core/post.mjs';
import { computeStats } from '../src/core/achievements.mjs';

const P = { toString: 1, valueOf: 1 };
const now = 1_800_000_000_000;
const exercises = JSON.parse(readFileSync(new URL('../src/data/exercises.json', import.meta.url)));
const byId = Object.fromEntries((Array.isArray(exercises) ? exercises : exercises.exercises).map((e) => [e.id, e]));
const set = () => ({ idx: 0, type: 'normal', weight: 60, reps: 5, done: true, doneAt: now, bwAtSet: 80, metric: 70, oneRM: 70, rating: 100 });
const workout = () => ({ id: 'w1', schemaVersion: 1, startedMs: now - 3600000, endedMs: now, dateKey: '2027-01-15', sex: 'm', stats: { volume: 300, workingSets: 1, prs: 0, durationSec: 3600 }, entries: [{ id: 'e1', exerciseId: 'barbell-bench-press', restSec: 90, sets: [set()] }] });
const load = (w) => repairWorkout(migrateWorkout(w));
const run = (list) => {
  bestsFrom(list);
  rankBonus({ workouts: list, byId, ratings: {}, now });
  computeStats({ workouts: list, game: { achievements: { unlocked: {} }, streak: { best: 0 } }, customCount: 0, plansCount: 0 });
  summarize({ workouts: list });
};

test('every numeric field of a workout with an object value is repaired and nothing throws', () => {
  const paths = [['stats', 'volume'], ['stats', 'workingSets'], ['stats', 'prs'], ['stats', 'durationSec'], ['stats'], ['startedMs'], ['endedMs'], ['rewards'], ['wod'], ['schemaVersion'], ['dateKey'],
    ...['weight', 'reps', 'metric', 'oneRM', 'rating', 'bwAtSet', 'doneAt'].map((k) => ['entries', 0, 'sets', 0, k]), ['entries', 0, 'exerciseId'], ['entries', 0, 'restSec']];
  for (const path of paths) {
    for (const bad of [P, { toString: 1 }, [P]]) {
      const w = workout();
      let o = w; for (const k of path.slice(0, -1)) o = o[k];
      o[path.at(-1)] = bad;
      assert.doesNotThrow(() => run([load(w)]), path.join('.'));
    }
  }
});

test('the attacked backup is accepted and its value becomes harmless', () => {
  const w = workout(); w.stats.volume = P;
  const res = validateBackup(JSON.stringify(buildBackup({ data: { workouts: [w], deleted: { workouts: [] } }, appVersion: '1.61.7', now })));
  assert.equal(res.ok, true);
  assert.equal(load(res.backup.data.workouts[0]).stats.volume, 0);
});

test('WOD results and rewards with bad values are repaired', () => {
  const w = load({ ...workout(), wod: { id: 'cindy', name: P, division: 'rx', score: { type: 'rounds', rounds: P, reps: 3 } }, rewards: { xp: P, drachmas: 5, milestones: [P] } });
  assert.equal(w.wod.score.rounds, 0);
  assert.equal(w.rewards.xp, 0);
  assert.deepEqual(w.rewards.milestones, []);
  run([w]);
});

test('real data comes back unchanged (same object)', () => {
  const w = { ...workout(), rewards: { valid: true, xp: 50, milestones: [{ days: 7, drachmas: 10 }], achievements: ['a'], breakdown: { setXp: 10 } } };
  assert.equal(repairWorkout(w), w);
  assert.equal(stripCoercers(w), w);
  const blob = new Blob(['x']);
  assert.equal(stripCoercers(blob), blob);
});
