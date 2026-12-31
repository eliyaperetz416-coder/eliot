import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readHistory, matchAll, buildWorkouts, fitImport } from '../src/core/import-history.mjs';
import { packData, unpackData, unreadableCopy, byteLength, MAX_SYNC_BYTES, MAX_UNPACKED_BYTES } from '../src/core/sync.mjs';
import { validData, EMPTY_DATA } from '../src/core/backup.mjs';
import { afterEdit } from '../src/core/post.mjs';
import { exercises, byId } from './helpers.mjs';

const NAMES = ['Bench Press (Barbell)', 'Squat (Barbell)'];
const make = (count, sets, random) => {
  let csv = 'Date,Workout Name,Exercise Name,Set Order,Weight (kg),Reps\n';
  for (let w = 0; w < count; w++) {
    const d = new Date(Date.UTC(2020, 0, 1) + w * 86400000).toISOString().slice(0, 10);
    for (let s = 0; s < sets; s++) csv += `${d} 10:00:00,x,${NAMES[s % 2]},${s},${random ? (20 + Math.random() * 200).toFixed(2) : 100},${random ? 1 + Math.floor(Math.random() * 30) : 5}\n`;
  }
  const r = readHistory(csv);
  return buildWorkouts(r.groups, matchAll(NAMES, exercises), byId, { bodyweightAt: () => 80 }).workouts;
};
const copyAfter = async (base, added) => {
  const data = { ...base, workouts: afterEdit(structuredClone([...base.workouts, ...added]), byId).workouts };
  return { data, packed: await packData(data) };
};

for (const [label, random] of [['packs badly (too big for the row)', true], ['packs well but unpacks too large', false]]) {
  test(`an import that ${label} keeps only the newest workouts that fit`, async () => {
    const imported = make(1500, 33, random);
    const base = { ...EMPTY_DATA };
    const fit = await fitImport(base, imported, byId);
    assert.ok(fit.workouts.length > 0 && fit.dropped > 0);
    assert.equal(fit.workouts.length + fit.dropped, imported.length);
    assert.equal(fit.workouts.at(-1).id, imported.at(-1).id);
    const { data, packed } = await copyAfter(base, fit.workouts);
    assert.ok(validData(data));
    assert.ok(byteLength(JSON.stringify({ data: packed })) <= MAX_SYNC_BYTES);
    assert.ok(packed.bytes <= MAX_UNPACKED_BYTES);
    assert.equal(unreadableCopy(data, packed), false);
    await unpackData(packed);
  });
}

test('a normal import is kept whole, and the account workouts are not changed by the check', async () => {
  const own = make(3, 6, false);
  const before = JSON.stringify(own);
  const imported = make(40, 12, true).slice(3);
  const fit = await fitImport({ ...EMPTY_DATA, workouts: own }, imported, byId);
  assert.equal(fit.dropped, 0);
  assert.equal(fit.workouts.length, imported.length);
  assert.equal(JSON.stringify(own), before);
});

test('a copy above the unpacked, ratio or value limit is flagged; the sync write reports it as too-big before sending', () => {
  const p = (bytes, z) => ({ packed: 'gzip-b64-1', workouts: 'packed', bytes, z: 'a'.repeat(z) });
  assert.equal(unreadableCopy({}, p(MAX_UNPACKED_BYTES + 1, 600_000)), true);
  assert.equal(unreadableCopy({}, p(1_000_000, 1000)), true); // over 60 times
  assert.equal(unreadableCopy({ a: Array.from({ length: 200_001 }, () => []) }, p(600_000, 100_000)), true);
  assert.equal(unreadableCopy({}, p(1000, 500)), false);
  assert.match(readFileSync(new URL('../src/ui/sync.js', import.meta.url), 'utf8'), /if \(unreadableCopy\(data, row\.data\)\) return 'too-big';/);
});
