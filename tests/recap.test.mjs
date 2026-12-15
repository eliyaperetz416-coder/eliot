import test from 'node:test';
import assert from 'node:assert/strict';
import { weekRecap } from '../src/core/recap.mjs';

const w = (dateKey, stats = {}) => ({ id: dateKey, dateKey, startedMs: Date.parse(`${dateKey}T10:00:00Z`), stats: { workingSets: 10, volume: 1000, prs: 0, durationSec: 3600, ...stats } });
// 2026-12-15 is a Tuesday. Sunday-first week: 13..19 Dec. Monday-first week: 14..20 Dec.
const TODAY = '2026-12-15';

test('this week counts only its own days, Sunday first', () => {
  const r = weekRecap([w('2026-12-06'), w('2026-12-13'), w('2026-12-15', { prs: 2 })], TODAY, { firstDay: 0 });
  assert.equal(r.keys[0], '2026-12-13'); assert.equal(r.keys[6], '2026-12-19');
  assert.equal(r.current.workouts, 2); assert.equal(r.current.prs, 2); assert.equal(r.current.volume, 2000); assert.equal(r.current.minutes, 120);
  assert.deepEqual(r.trained, [true, false, true, false, false, false, false]);
  assert.equal(r.previous.workouts, 1); assert.equal(r.delta.workouts, 1); assert.equal(r.hasPrevious, true);
});

test('Monday-first moves the border', () => {
  const r = weekRecap([w('2026-12-07'), w('2026-12-14')], TODAY, { firstDay: 1 });
  assert.equal(r.keys[0], '2026-12-14'); assert.equal(r.current.workouts, 1); assert.equal(r.previous.workouts, 1);
});

test('last week (back = 1) and two workouts on one day', () => {
  const r = weekRecap([w('2026-12-08'), w('2026-12-08'), w('2026-12-15')], TODAY, { firstDay: 0, back: 1 });
  assert.equal(r.keys[0], '2026-12-06'); assert.equal(r.current.workouts, 2); assert.equal(r.current.days, 1);
  assert.equal(r.previous.workouts, 0); assert.equal(r.hasPrevious, false);
});

test('an empty week, and workouts without stats do not break it', () => {
  assert.equal(weekRecap([], TODAY).empty, true);
  const r = weekRecap([{ id: 'x', startedMs: Date.parse('2026-12-15T10:00:00Z') }], TODAY);
  assert.equal(r.current.workouts, 1); assert.equal(r.current.sets, 0); assert.equal(r.current.volume, 0);
});

test('crossing a year border still counts 7 days', () => {
  const r = weekRecap([w('2026-12-31'), w('2027-01-02')], '2027-01-01', { firstDay: 0 });
  assert.equal(r.keys.length, 7); assert.equal(r.current.workouts, 2);
});

test('a week still going is set against the same point of the week before, not the whole week', () => {
  // Tuesday 2026-12-15, Sunday-first: this week 13..19. Last week 6..12: 3 workouts, but only the Sunday one is inside "Sunday to Tuesday".
  const ws = [w('2026-12-06'), w('2026-12-10'), w('2026-12-12'), w('2026-12-13'), w('2026-12-15')];
  const r = weekRecap(ws, TODAY, { firstDay: 0 });
  assert.equal(r.samePoint, true); assert.equal(r.current.workouts, 2);
  assert.equal(r.previous.workouts, 1); assert.equal(r.delta.workouts, 1, 'ahead, not behind');
});

test('last week and the last day of a week are compared in full', () => {
  const ws = [w('2026-12-06'), w('2026-12-10'), w('2026-12-12'), w('2026-12-13')];
  assert.equal(weekRecap(ws, TODAY, { firstDay: 0, back: 1 }).samePoint, false);
  const sat = weekRecap(ws, '2026-12-19', { firstDay: 0 });
  assert.equal(sat.samePoint, false); assert.equal(sat.previous.workouts, 3);
});
