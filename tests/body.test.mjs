import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanMeasure, cleanEntry, cleanBody, addEntry, removeEntry, deltas, comparePair, droppedIds, MAX_ENTRIES, EMPTY_BODY } from '../src/core/body.mjs';

const e = (id, dateKey, m = {}, photo = false) => ({ id, dateKey, photo, m });

test('measures: centimetres between 20 and 250, comma accepted, junk refused', () => {
  assert.equal(cleanMeasure('98,5'), 98.5); assert.equal(cleanMeasure(81.24), 81.2);
  for (const bad of [19.9, 250.1, NaN, Infinity, '', 'abc', null, undefined, {}, [], -5]) assert.equal(cleanMeasure(bad), null, String(bad));
});

test('an entry needs a real date, a safe id, and a photo or a measure', () => {
  assert.deepEqual(cleanEntry(e('a1', '2026-12-15', { waist: 80, evil: 5 })), { id: 'a1', dateKey: '2026-12-15', photo: false, m: { waist: 80 } });
  assert.ok(cleanEntry(e('a1', '2026-12-15', {}, true)));
  assert.equal(cleanEntry(e('a1', '2026-12-15', {})), null, 'nothing to keep');
  assert.equal(cleanEntry(e('A B', '2026-12-15', { waist: 80 })), null, 'unsafe id');
  assert.equal(cleanEntry(e('a1', '2026-02-30', { waist: 80 })), null, 'not a real day');
  assert.equal(cleanEntry(e('a1', 'x', { waist: 80 })), null);
  assert.equal(cleanEntry({ id: 'a1', dateKey: '2026-12-15', photo: 'yes', m: { waist: 80 } }).photo, false, 'photo must be true');
  assert.equal(cleanEntry(null), null);
});

test('the body list: newest first, no duplicate ids, capped, bad input becomes empty', () => {
  const b = cleanBody({ entries: [e('x', '2026-01-01', { waist: 90 }), e('y', '2026-03-01', { waist: 88 }), e('y', '2026-04-01', { waist: 1 }), 5, null] });
  assert.deepEqual(b.entries.map((x) => x.id), ['y', 'x']);
  assert.deepEqual(cleanBody('nope'), EMPTY_BODY); assert.deepEqual(cleanBody({ entries: 'x' }), EMPTY_BODY);
  const many = { entries: Array.from({ length: MAX_ENTRIES + 5 }, (_, i) => e(`i${i}`, `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, { waist: 80 })) };
  assert.equal(cleanBody(many).entries.length, MAX_ENTRIES);
});

test('add, replace by id, remove, and which ids fall off the cap', () => {
  let b = addEntry(EMPTY_BODY, e('a', '2026-01-01', { waist: 90 }));
  b = addEntry(b, e('b', '2026-02-01', { waist: 88 }));
  b = addEntry(b, e('a', '2026-01-01', { waist: 91 }));
  assert.equal(b.entries.length, 2); assert.equal(b.entries.find((x) => x.id === 'a').m.waist, 91);
  assert.equal(addEntry(b, e('c', '2026-01-01', {})), b, 'an empty entry changes nothing');
  assert.deepEqual(removeEntry(b, 'a').entries.map((x) => x.id), ['b']);
  const full = { entries: Array.from({ length: MAX_ENTRIES }, (_, i) => e(`i${i}`, `2026-01-01`, { waist: 80 })) };
  const after = addEntry(full, e('new', '2027-01-01', { waist: 80 }));
  assert.equal(droppedIds(full, after).length, 1);
});

test('change against the next older entry that has the same measure', () => {
  const b = cleanBody({ entries: [e('c', '2026-03-01', { waist: 86, arm: 35 }), e('b', '2026-02-01', { waist: 88 }), e('a', '2026-01-01', { waist: 90, arm: 34 })] });
  assert.deepEqual(deltas(b, b.entries[0]), { waist: -2, arm: 1 });
  assert.deepEqual(deltas(b, b.entries[2]), {});
});

test('compare: the oldest and the newest photo, only with two photos', () => {
  const b = cleanBody({ entries: [e('c', '2026-03-01', {}, true), e('b', '2026-02-01', { waist: 80 }), e('a', '2026-01-01', {}, true)] });
  const p = comparePair(b); assert.equal(p.before.id, 'a'); assert.equal(p.after.id, 'c');
  assert.equal(comparePair(cleanBody({ entries: [e('a', '2026-01-01', {}, true)] })), null);
});
