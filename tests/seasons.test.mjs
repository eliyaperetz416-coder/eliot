import test from 'node:test';
import assert from 'node:assert/strict';
import { seasonOf, medalFor, nextMedal, seasonList, MEDALS } from '../src/core/seasons.mjs';

const w = (dateKey) => ({ id: dateKey + Math.random(), dateKey, startedMs: Date.parse(`${dateKey}T10:00:00Z`) });

test('a date belongs to its calendar quarter', () => {
  assert.deepEqual(seasonOf('2026-01-01'), { id: '2026-1', year: 2026, q: 1, startKey: '2026-01-01', endKey: '2026-03-31' });
  assert.equal(seasonOf('2026-06-30').id, '2026-2'); assert.equal(seasonOf('2026-06-30').endKey, '2026-06-30');
  assert.equal(seasonOf('2026-09-30').q, 3); assert.equal(seasonOf('2026-10-01').q, 4);
  assert.equal(seasonOf('2026-12-15').endKey, '2026-12-31');
});

test('medals: 10 / 25 / 40 days', () => {
  assert.deepEqual(MEDALS.map((m) => m.days), [10, 25, 40]);
  assert.equal(medalFor(0), 'none'); assert.equal(medalFor(9), 'none'); assert.equal(medalFor(10), 'bronze');
  assert.equal(medalFor(24), 'bronze'); assert.equal(medalFor(25), 'silver'); assert.equal(medalFor(40), 'gold'); assert.equal(medalFor(90), 'gold');
  assert.deepEqual(nextMedal(12), { id: 'silver', days: 25, need: 13 }); assert.equal(nextMedal(40), null);
});

test('the list: current season first, days counted once, older seasons back to the first workout', () => {
  const ws = [w('2026-12-01'), w('2026-12-01'), w('2026-12-02'), w('2026-09-10'), w('2026-04-01')];
  const l = seasonList(ws, '2026-12-15');
  assert.deepEqual(l.map((s) => s.id), ['2026-4', '2026-3', '2026-2']);
  assert.equal(l[0].current, true); assert.equal(l[0].days, 2); assert.equal(l[0].daysLeft, 16); assert.equal(l[1].days, 1);
  assert.equal(l[1].daysLeft, 0);
});

test('no workouts: only the current season; future days and bad keys are ignored', () => {
  assert.equal(seasonList([], '2026-12-15').length, 1);
  const l = seasonList([w('2027-01-05'), { id: 'x', dateKey: 'nope' }], '2026-12-15');
  assert.equal(l.length, 1); assert.equal(l[0].days, 0);
});

test('year border: Winter 2027 follows Autumn 2026', () => {
  const l = seasonList([w('2026-11-02'), w('2027-01-03')], '2027-01-04');
  assert.deepEqual(l.map((s) => s.id), ['2027-1', '2026-4']);
});

test('at most 12 seasons', () => {
  assert.equal(seasonList([w('2020-01-01')], '2026-12-15').length, 12);
});
