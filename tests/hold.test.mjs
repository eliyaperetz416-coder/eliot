import test from 'node:test';
import assert from 'node:assert/strict';
import { holdPhase, HOLD_READY_SEC } from '../src/core/timer.mjs';

test('three seconds to get ready, then whole seconds', () => {
  assert.equal(HOLD_READY_SEC, 3);
  assert.deepEqual(holdPhase(1000, 1000), { ready: 3, sec: 0 });
  assert.deepEqual(holdPhase(1000, 2001), { ready: 2, sec: 0 });
  assert.deepEqual(holdPhase(1000, 3999), { ready: 1, sec: 0 });
  assert.deepEqual(holdPhase(1000, 4000), { ready: 0, sec: 0 });
  assert.deepEqual(holdPhase(1000, 4999), { ready: 0, sec: 0 });
  assert.deepEqual(holdPhase(1000, 49000), { ready: 0, sec: 45 });
});
