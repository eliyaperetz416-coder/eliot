import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPauses, activePause, canStartPause, startPause, endPause, pausesUsed, shiftTime, intervals, shiftInputs, PAUSE_MAX_DAYS } from '../src/core/pause.mjs';
import { rankBonus, setPauses, setQuestClaims } from '../src/core/bonus.mjs';
import { migrateSettings } from '../src/core/settings.mjs';
import { byId } from './helpers.mjs';

const day = (key, h = 12) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, h).getTime(); };
const wk = (key) => ({ id: key, dateKey: key, startedMs: day(key), endedMs: day(key) + 3600000, stats: { volume: 5000, workingSets: 12, prs: 0 }, entries: [{ id: 'e', exerciseId: 'barbell-bench-press-medium-grip', sets: [0, 1, 2, 3].map((i) => ({ idx: i, type: 'normal', weight: 60, reps: 8, done: true })) }] });

test('a pause list is cleaned: valid dates, at most 14 days, no overlap, at most two a calendar year', () => {
  const ok = { from: '2026-03-01', to: '2026-03-14' };
  assert.deepEqual(cleanPauses([ok]), [ok]);
  assert.deepEqual(cleanPauses([{ from: '2026-03-01', to: '2026-03-15' }]), [], '15 days is too long');
  assert.deepEqual(cleanPauses([{ from: '2026-03-10', to: '2026-03-01' }, { from: 'x', to: 'y' }, null, 5, { from: '2026-02-30x', to: '2026-03-01' }]), []);
  assert.equal(cleanPauses([ok, { from: '2026-03-10', to: '2026-03-12' }]).length, 1, 'overlap dropped');
  const three = ['2026-01-01', '2026-04-01', '2026-07-01'].map((from) => ({ from, to: from }));
  assert.equal(cleanPauses(three).length, 2, 'a third pause in one year is dropped');
  assert.equal(cleanPauses([...three, { from: '2027-01-01', to: '2027-01-02' }]).length, 3, 'a new year starts again');
  assert.deepEqual(cleanPauses('nope'), []);
});

test('starting and ending a pause: up to 14 days, two a year, one at a time', () => {
  let p = startPause([], '2026-12-16', 30);
  assert.deepEqual(p, [{ from: '2026-12-16', to: '2026-12-29' }], 'capped at 14 days');
  assert.equal(activePause(p, '2026-12-20').from, '2026-12-16');
  assert.equal(activePause(p, '2026-12-30'), null);
  assert.deepEqual(canStartPause(p, '2026-12-20'), { ok: false, reason: 'active' });
  p = endPause(p, '2026-12-20');
  assert.deepEqual(p, [{ from: '2026-12-16', to: '2026-12-19' }], 'ends yesterday; the days already paused stay paused');
  assert.equal(canStartPause(p, '2026-12-20').ok, true);
  p = startPause(p, '2026-12-20', 1);
  assert.equal(pausesUsed(p, '2026-12-20'), 2);
  assert.deepEqual(canStartPause(p, '2026-12-25'), { ok: false, reason: 'year' });
  assert.deepEqual(startPause(p, '2026-12-25', 3), p, 'not allowed: unchanged');
  assert.deepEqual(endPause([{ from: '2026-12-20', to: '2026-12-22' }], '2026-12-20'), [], 'a pause that began today just disappears');
  assert.equal(PAUSE_MAX_DAYS, 14);
});

test('time shifts back by the paused days before it; a time inside a pause lands on its start', () => {
  const ivs = intervals([{ from: '2026-12-10', to: '2026-12-12' }]); // 3 days
  const D = 86400000;
  assert.equal(shiftTime(day('2026-12-05'), ivs), day('2026-12-05'), 'before: untouched');
  assert.equal(shiftTime(day('2026-12-11'), ivs), new Date(2026, 11, 10).getTime(), 'inside: the start of the pause');
  assert.ok(Math.abs(shiftTime(day('2026-12-20'), ivs) - (day('2026-12-20') - 3 * D)) <= 3600000, 'after: back by 3 days (DST aside)');
  assert.equal(shiftInputs({ workouts: [1], claims: {}, now: 5 }, []).workouts[0], 1, 'no pause: same inputs');
});

test('a 14-day pause leaves the fading rank bonus where it was; without it the bonus fades', () => {
  setQuestClaims({}); setPauses([]);
  const ratings = { 'barbell-bench-press-medium-grip': 400 };
  const workouts = ['2026-11-26', '2026-11-28', '2026-11-30', '2026-12-02', '2026-12-04', '2026-12-06'].map(wk);
  const at = (key) => rankBonus({ workouts, byId, ratings, now: day(key, 20), weeklyGoal: 3, claims: {} });
  const before = at('2026-12-07');
  assert.ok(before.total > 0);
  const faded = at('2026-12-21'); // 14 days later, nothing trained
  assert.ok(faded.total < before.total, `it fades without a pause (${faded.total} < ${before.total})`);
  setPauses([{ from: '2026-12-07', to: '2026-12-20' }]);
  const held = at('2026-12-21');
  setPauses([]);
  const mid = (() => { setPauses([{ from: '2026-12-07', to: '2026-12-20' }]); const r = at('2026-12-14'); setPauses([]); return r; })();
  assert.equal(mid.total, before.total, 'while paused it is frozen too');
  assert.ok(held.total >= before.total - 1 && held.total > faded.total, `with the pause it stays (${held.total}) instead of fading to ${faded.total}`);
  assert.ok(held.total <= before.total + 2, 'and it does not grow either');
});

test('a bad or changed backup cannot give more pause days: settings are cleaned on load', () => {
  const s = migrateSettings({ schemaVersion: 3, pauses: [{ from: '2026-01-01', to: '2026-12-31' }, { from: '2026-02-01', to: '2026-02-03' }, 7] });
  assert.deepEqual(s.pauses, [{ from: '2026-02-01', to: '2026-02-03' }]);
  assert.deepEqual(migrateSettings({}).pauses, []);
});
