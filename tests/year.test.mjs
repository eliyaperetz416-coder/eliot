import test from 'node:test';
import assert from 'node:assert/strict';
import { yearRecap, yearBest, recapYears, inYear } from '../src/core/year.mjs';

const byId = { bench: { id: 'bench', type: 'weight', ranked: true }, plank: { id: 'plank', type: 'time' }, curl: { id: 'curl', type: 'weight' } };
const set = (weight, reps, extra = {}) => ({ done: true, weight, reps, ...extra });
const w = (dateKey, entries, stats = {}) => ({ id: dateKey + Math.random(), dateKey, startedMs: Date.parse(`${dateKey}T10:00:00Z`), entries, stats: { workingSets: 5, volume: 1000, prs: 1, durationSec: 3600, ...stats } });

test('counts one calendar year only and the days once', () => {
  const ws = [w('2025-12-31', []), w('2026-01-01', []), w('2026-01-01', []), w('2026-06-10', []), w('2027-01-01', [])];
  const r = yearRecap(ws, 2026, byId);
  assert.equal(r.current.workouts, 3); assert.equal(r.current.days, 2); assert.equal(r.current.volume, 3000); assert.equal(r.current.minutes, 180);
  assert.equal(r.months[0], true); assert.equal(r.months[5], true); assert.equal(r.months[1], false);
  assert.equal(yearRecap(ws, 2024, byId).empty, true);
});

test('heaviest set and most trained exercise skip warm-ups, time moves and absurd numbers', () => {
  const ws = [w('2026-03-01', [{ exerciseId: 'bench', sets: [set(60, 10, { type: 'warmup' }), set(100, 5), set(100, 8), set(5000, 5)] }, { exerciseId: 'plank', sets: [set(0, 60), set(0, 60), set(0, 60), set(0, 60)] }, { exerciseId: 'curl', sets: [set(20, 10)] }])];
  const r = yearRecap(ws, 2026, byId);
  assert.deepEqual(r.heaviest, { id: 'bench', weight: 100, reps: 8 });
  assert.equal(r.top.id, 'plank'); assert.equal(r.top.sets, 4);
});

test('workouts without stats or entries do not break it', () => {
  const r = yearRecap([{ id: 'x', startedMs: Date.parse('2026-05-05T10:00:00Z') }, { id: 'y', dateKey: 'bad', startedMs: 1 }], 2026, byId);
  assert.equal(r.current.workouts, 1); assert.equal(r.current.sets, 0); assert.equal(r.heaviest, null); assert.equal(r.top, null);
});

test("this year's best is only from this year", () => {
  const mk = (d, kg) => w(d, [{ exerciseId: 'curl', sets: [set(kg, 5, { metric: kg * 1.2 })] }]);
  const ws = [mk('2025-11-01', 50), mk('2026-02-01', 30), mk('2026-03-01', 35)];
  assert.equal(yearBest(ws, 'curl', 2026, byId), 42);
  assert.equal(yearBest(ws, 'curl', 2025, byId), 60);
  assert.equal(yearBest(ws, 'curl', 2024, byId), null);
  assert.equal(inYear(ws, 2026).length, 2);
});

test('last year is offered only in January and February, and only with workouts', () => {
  const ws = [w('2025-10-01', [])];
  assert.deepEqual(recapYears(ws, '2026-01-15'), [2026, 2025]);
  assert.deepEqual(recapYears(ws, '2026-03-01'), [2026]);
  assert.deepEqual(recapYears([], '2026-01-15'), [2026]);
});
