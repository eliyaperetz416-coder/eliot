import test from 'node:test';
import assert from 'node:assert/strict';
import { validData, MAX_TOTAL_SETS } from '../src/core/backup.mjs';
import { evaluatePR, newTracker, pushTracked, WEEK_MS } from '../src/core/prs.mjs';
import { afterEdit } from '../src/core/post.mjs';
import fs from 'node:fs';

const ex = JSON.parse(fs.readFileSync(new URL('../src/data/exercises.json', import.meta.url), 'utf8'));
const list = Array.isArray(ex) ? ex : ex.exercises;
const e0 = list.find((x) => x.ranked) ?? list[0];
const byId = Object.fromEntries(list.map((x) => [x.id, x]));
const mk = (i, entries, sets) => ({ id: 'w' + i, startedMs: 1e12 + i * 1e6, endedMs: 1e12 + i * 1e6 + 5e5, dateKey: '2026-01-01',
  entries: Array.from({ length: entries }, () => ({ exerciseId: e0.id, sets: Array.from({ length: sets }, (_, j) => ({ done: true, reps: 5, weight: 50, type: 'normal', doneAt: 1e12 + i * 1e6 + j })) })) });

test('validData refuses the total-sets bomb; the 40k-sets copy is accepted but recalculates fast', () => {
  const ws40 = [mk(0, 100, 200), mk(1, 100, 200)];
  assert.equal(validData({ workouts: ws40 }), true);
  const t0 = Date.now(); afterEdit(ws40, byId); assert.ok(Date.now() - t0 < 5000);
  const many = Array.from({ length: 4 }, (_, i) => mk(i, 20, 200)); // 16,000 sets, ok
  assert.equal(validData({ workouts: many }), true);
  const over = Array.from({ length: 20 }, (_, i) => mk(i, 20, 200)); // 80,000 > cap
  assert.ok(MAX_TOTAL_SETS < 80000);
  assert.equal(validData({ workouts: over }), false);
});

test('tracker gives the same answers as the old array code, in and out of time order', () => {
  const old = ({ metric, at, history }) => {
    if (!(metric > 0)) return { first: false, weekly: false, allTime: false };
    if (!history.length) return { first: true, weekly: false, allTime: false };
    const best = Math.max(...history.map((h) => h.metric));
    const recent = history.filter((h) => h.at >= at - WEEK_MS && h.at <= at);
    return { first: false, weekly: recent.length > 0 && metric > Math.max(...recent.map((h) => h.metric)), allTime: metric > best };
  };
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (const ordered of [true, false]) {
    const hist = []; const t = newTracker();
    let at = 1e9;
    for (let i = 0; i < 400; i++) {
      at = ordered ? at + Math.floor(rnd() * 3 * WEEK_MS / 10) : 1e9 + Math.floor(rnd() * 5 * WEEK_MS);
      const metric = rnd() < 0.1 ? 0 : Math.round(rnd() * 100);
      assert.deepEqual(evaluatePR({ metric, at, history: t }), old({ metric, at, history: hist }), `i=${i} ordered=${ordered}`);
      if (metric > 0) { hist.push({ metric, at }); pushTracked(t, { metric, at }); }
    }
  }
});

test('recalc of a big allowed account is fast', () => {
  const ws = Array.from({ length: 300 }, (_, i) => mk(i, 1, 100)); // 30,000 sets of one exercise
  assert.equal(validData({ workouts: ws }), true);
  const t = Date.now(); afterEdit(ws, byId);
  assert.ok(Date.now() - t < 5000, 'took ' + (Date.now() - t));
});

test('round 2: any order of doneAt is fast and numeric-string doneAt behaves as before', () => {
  for (const mode of ['rand', 'desc', 'zigzag']) {
    const ws = Array.from({ length: 300 }, (_, i) => ({ id: 'w' + i, startedMs: 1e12 + i * 1000, endedMs: 1e12 + i * 1000 + 500, dateKey: '2026-01-01',
      entries: [{ exerciseId: e0.id, sets: Array.from({ length: 200 }, (_, j) => ({ done: true, reps: 5, weight: 50, type: 'normal',
        doneAt: mode === 'desc' ? 1e12 + (300 - i) * 1000 + (200 - j) : mode === 'zigzag' ? 1e12 + ((i * 200 + j) % 2 ? 1e3 : 0) + (i % 2 ? -5e5 : 0) : 1e12 + Math.floor(Math.random() * 6 * 864e5) })) }] }));
    assert.equal(validData({ workouts: ws }), true);
    const t0 = Date.now(); afterEdit(ws, byId); assert.ok(Date.now() - t0 < 3000, mode + ' took ' + (Date.now() - t0));
  }
  const tr = newTracker([{ metric: 50, at: 1e12 }, { metric: 60, at: '1000000000100' }]);
  assert.deepEqual(evaluatePR({ metric: 55, at: 1e12 + 200, history: tr }), { first: false, weekly: false, allTime: false });
  assert.deepEqual(evaluatePR({ metric: 70, at: '1000000000300', history: tr }), { first: false, weekly: true, allTime: true });
});

test('history import stops adding workouts past the total-sets cap', async () => {
  const { buildWorkouts } = await import('../src/core/import-history.mjs');
  const groups = Array.from({ length: 10 }, (_, i) => ({ key: 'k' + i, name: 'x', startMs: 1.7e12 + i * 864e5, endMs: 1.7e12 + i * 864e5 + 3e6, sets: Array.from({ length: 100 }, () => ({ exercise: 'Bench', weight: 50, reps: 5, seconds: null, warmup: false })) }));
  const matches = new Map([['Bench', { id: e0.id }]]);
  const r = buildWorkouts(groups, matches, byId, { maxSets: 350 });
  assert.equal(r.workouts.length, 3); assert.equal(r.sets, 300); assert.equal(r.cut, 7);
  assert.equal(r.workouts.at(-1).startedMs, groups[9].startMs);
  assert.equal(buildWorkouts(groups, matches, byId, { maxSets: 0 }).workouts.length, 0);
  assert.equal(buildWorkouts(groups, matches, byId).workouts.length, 10);
});
