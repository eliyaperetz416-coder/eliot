// Security nightly 2026-12-14: a folder without a text name in a cloud copy must not lock the Workouts tab.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validData, folderOk } from '../src/core/backup.mjs';
import { groupByFolder, newFolder } from '../src/core/routines.mjs';

test('a folder without a text name is refused', () => {
  assert.equal(validData({ folders: [{ id: 'f1' }, { id: 'f2' }] }), false);
  assert.equal(validData({ folders: [{ id: 'f1', name: 5 }] }), false);
  assert.ok(validData({ folders: [newFolder('Legs')] }));
  assert.ok(folderOk(newFolder('')));
});

test('grouping still works when names are missing', () => {
  const g = groupByFolder([{ id: 'f1' }, { id: 'f2', name: 'B' }], [{ id: 'r', folderId: 'f1', createdMs: 1, entries: [] }]);
  assert.equal(g.length, 3);
});
