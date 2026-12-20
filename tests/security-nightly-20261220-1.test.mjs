import test from 'node:test';
import assert from 'node:assert/strict';
import { validData, cleanRenames, renamesOk, basesOk } from '../src/core/backup.mjs';
import { exerciseRankTable } from '../src/core/views.mjs';

test('renames: only text names up to 60 characters are accepted', () => {
  assert.equal(validData({ renames: { a: { he: 'סקוואט 💪', en: 'x'.repeat(60) } } }), true);
  assert.equal(validData({ renames: { a: { he: { x: 1 }, en: 5 } } }), false);
  assert.equal(validData({ renames: { a: { en: 'x'.repeat(61) } } }), false);
  assert.equal(validData({ renames: { a: 'x' } }), false);
  assert.equal(validData({ renames: JSON.parse('{"__proto__":{"he":"x"}}') }), false);
  assert.equal(validData({ renames: { a: [1] } }), false);
  assert.equal(validData({ bases: { a: 'x' } }), false);
  assert.equal(validData({ bases: { a: 20 } }), true);
  assert.equal(renamesOk(undefined), true); assert.equal(basesOk(undefined), true);
});
test('cleanRenames heals stored bad values and keeps real ones', () => {
  const c = cleanRenames(JSON.parse('{"a":{"he":{"x":1},"en":5},"b":{"he":" שלום ","en":"y"},"c":{"en":"' + 'z'.repeat(90) + '"},"__proto__":{"he":"q"},"d":7}'));
  assert.deepEqual(Object.keys(c).sort(), ['b', 'c']);
  assert.deepEqual(c.b, { he: 'שלום', en: 'y' });
  assert.equal(c.c.en.length, 60);
  assert.deepEqual(cleanRenames(null), {}); assert.deepEqual(cleanRenames([1]), {});
});
test('Ranks sort by name does not throw after healing', () => {
  const h = cleanRenames({ a: { he: { x: 1 }, en: 5 } });
  const byId = { a: { id: 'a', nameEn: h.a?.en || 'Orig A' }, b: { id: 'b', nameEn: 'B' } };
  const bests = { a: { rating: 1, oneRM: 1, dateKey: '2026-12-01' }, b: { rating: 2, oneRM: 2, dateKey: '2026-12-01' } };
  exerciseRankTable(bests, byId, 'name', (e) => e.nameEn);
});
