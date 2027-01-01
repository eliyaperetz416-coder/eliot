import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatKg } from '../src/ui/format.js';

test('kilos: quarter plates are shown exactly, everything else keeps one decimal', () => {
  assert.deepEqual([1.25, 36.25, 11.25, 20, 2.5, 62.3744, 100.04].map(formatKg), ['1.25', '36.25', '11.25', '20', '2.5', '62.4', '100']);
});
