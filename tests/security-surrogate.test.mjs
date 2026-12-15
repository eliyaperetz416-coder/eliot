import test from 'node:test';
import assert from 'node:assert/strict';
import { safeText, planPayload } from '../src/core/crew.mjs';

test('safeText never leaves half an emoji and always makes valid JSON', () => {
  const t = safeText('a'.repeat(59) + '😀😀', 60);
  assert.equal([...t].length, 60);
  assert.doesNotThrow(() => assert.equal(JSON.parse(JSON.stringify(t)), t));
  assert.equal(safeText('x\ud83dy', 10), 'xy');
  assert.equal(safeText('x\ude00y', 10), 'xy');
  assert.equal(safeText('😀', 10), '😀');
  assert.equal(safeText(null, 5), '');
});
test('a routine name with a lone surrogate reaches the plan as clean text', () => {
  const routines = [{ id: 'r', name: 'Leg day \ud83d', entries: [] }];
  const p = planPayload({ schedule: { days: { 1: [{ kind: 'workout', ref: 'r' }] } }, routines, workouts: [], todayKey: '2026-12-15' });
  assert.equal(p.days[1][0].n, 'Leg day ');
  assert.doesNotMatch(JSON.stringify(p), /\\ud83d/i);
});
