import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restAfter, WARMUP_REST_SEC } from '../src/core/timer.mjs';

test('a warm-up set rests 30 seconds, other sets the full rest of the exercise', () => {
  assert.equal(WARMUP_REST_SEC, 30);
  assert.equal(restAfter({ restSec: 120 }, { type: 'warmup' }), 30);
  for (const type of ['normal', 'drop', 'failure']) assert.equal(restAfter({ restSec: 120 }, { type }), 120);
  assert.equal(restAfter({ restSec: 15 }, { type: 'warmup' }), 15, 'a shorter rest you chose stays');
});
