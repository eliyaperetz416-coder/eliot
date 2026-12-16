import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanNote, cleanNotes, withNote, NOTE_MAX, NOTES_MAX } from '../src/core/notes.mjs';
import { validateBackup, mergeData, EMPTY_DATA, validData } from '../src/core/backup.mjs';

test('a note is one clean line of at most 200 characters', () => {
  assert.equal(cleanNote('  seat at 4  '), 'seat at 4');
  assert.equal(cleanNote('seat\n\nat 4'), 'seat at 4', 'line breaks become a space');
  assert.equal(cleanNote('a​‮b\u0000c'), 'abc', 'invisible, direction and control characters are removed');
  assert.equal(cleanNote('x\ud83d'), 'x', 'a lone half of an emoji is removed');
  assert.equal([...cleanNote('😀'.repeat(300))].length, NOTE_MAX, 'cut by whole characters');
  assert.equal(cleanNote(null), ''); assert.equal(cleanNote(12), '12');
});

test('notes are cleaned: valid exercise ids, text only, empty dropped, at most 200', () => {
  assert.deepEqual(cleanNotes({ 'barbell-curl': ' narrow grip ', 'bad id!': 'x', plank: '', 'custom-abc': 5, __proto__: { x: 1 } }), { 'barbell-curl': 'narrow grip' });
  assert.deepEqual(cleanNotes([1, 2]), {}); assert.deepEqual(cleanNotes('x'), {}); assert.deepEqual(cleanNotes(null), {});
  const many = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`ex-${i}`, 'n']));
  assert.equal(Object.keys(cleanNotes(many)).length, NOTES_MAX);
});

test('withNote sets, changes and removes one note; a full list takes no new exercise', () => {
  let n = withNote({}, 'leg-press', 'seat at 4');
  assert.deepEqual(n, { 'leg-press': 'seat at 4' });
  n = withNote(n, 'leg-press', 'seat at 5'); assert.equal(n['leg-press'], 'seat at 5');
  n = withNote(n, 'leg-press', '   '); assert.deepEqual(n, {}, 'empty text removes it');
  assert.deepEqual(withNote({}, 'no good!', 'x'), {});
  const full = Object.fromEntries(Array.from({ length: NOTES_MAX }, (_, i) => [`ex-${i}`, 'n']));
  assert.deepEqual(withNote(full, 'new-one', 'x'), full);
  assert.equal(withNote(full, 'ex-1', 'changed')['ex-1'], 'changed');
});

test('notes travel in the backup: old files without notes load, a bad shape is refused, a merge keeps this phone\'s note', () => {
  assert.equal(validData({ workouts: [], notes: 'nope' }), false);
  assert.equal(validData({ workouts: [] }), true, 'an older file has no notes');
  assert.deepEqual(EMPTY_DATA.notes, {});
  const merged = mergeData({ ...EMPTY_DATA, notes: { plank: 'mine' } }, { ...EMPTY_DATA, notes: { plank: 'theirs', 'leg-press': 'seat 4' } });
  assert.deepEqual(merged.notes, { plank: 'mine', 'leg-press': 'seat 4' });
});
