import test from 'node:test';
import assert from 'node:assert/strict';
import { niceTicks, layoutSeries } from '../src/core/charts.mjs';
import { validData, EMPTY_DATA } from '../src/core/backup.mjs';

test('niceTicks always ends, even on huge, tiny or odd ranges', () => {
  for (const [a, b] of [[1e17, 1e17 + 16], [0, 1e300], [-1e300, 1e300], [1e-300, 2e-300], [NaN, 5], [1, Infinity], [5, 5]]) {
    const t = niceTicks(a, b);
    assert.ok(Array.isArray(t) && t.length <= 60);
  }
  assert.deepEqual(niceTicks(0, 100), [0, 25, 50, 75, 100]);
});
test('layoutSeries survives a huge weight', () => {
  const l = layoutSeries([{ t: 1, v: 1e17 }, { t: 2, v: 1e17 + 16 }]);
  assert.ok(Array.isArray(l.points));
});
test('a copy with an impossible bodyweight is refused, a normal one passes', () => {
  const ok = { ...EMPTY_DATA, bodyweight: [{ dateKey: '2026-12-01', dateKeyTime: '2026-12-01T08:00', kg: 80.5, ms: 1764576000000 }] };
  assert.equal(validData(ok), true);
  for (const kg of [1e17, -3, 0, NaN, '80', 1000]) assert.equal(validData({ ...ok, bodyweight: [{ ...ok.bodyweight[0], kg }] }), false);
  assert.equal(validData({ ...ok, bodyweight: [{ ...ok.bodyweight[0], ms: 'x' }] }), false);
});
