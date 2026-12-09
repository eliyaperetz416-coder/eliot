// Security round 2026-12-07: a backup (or account snapshot) with a broken workout shape must be refused,
// and a broken workout already saved must never stop the app from opening.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBackup, validateBackup, validData } from '../src/core/backup.mjs';
import { migrateWorkout } from '../src/core/draft.mjs';

const evil = [
  { id: 'w1', startedMs: 1, schemaVersion: 1, entries: 'boom' },
  { id: 'w2', startedMs: 1, schemaVersion: 1, entries: [null] },
  { id: 'w3', startedMs: 1, schemaVersion: 1, entries: [{ exId: 'x', sets: 'boom' }] },
  { id: 'w4', startedMs: 1, schemaVersion: 1, entries: [{ exId: 'x', sets: [7] }] },
];

test('a backup with a broken workout shape is refused', () => {
  for (const w of evil) {
    assert.equal(validData({ workouts: [w] }), false, w.id);
    const file = JSON.stringify(buildBackup({ data: { workouts: [w] }, appVersion: 't', now: 0 }));
    assert.equal(validateBackup(file).ok, false, w.id);
  }
  assert.equal(validData({ workouts: [{ id: 'ok', startedMs: 1, entries: [{ exId: 'x', sets: [{ weight: 50, reps: 5 }] }] }] }), true);
  assert.equal(validData({ workouts: [{ id: 'old', startedMs: 1 }] }), true);
});

test('a broken workout already saved still opens', () => {
  for (const w of evil) {
    const out = migrateWorkout(w);
    assert.ok(Array.isArray(out.entries), w.id);
    for (const e of out.entries) assert.ok(Array.isArray(e.sets), w.id);
  }
  const good = migrateWorkout({ id: 'g', startedMs: 1, schemaVersion: 1, entries: [{ exId: 'x', sets: [{ weight: 50, reps: 5 }] }] });
  assert.equal(good.entries[0].sets[0].weight, 50);
});
