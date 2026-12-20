import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { unpackData, packData, PACK_FORMAT, MAX_UNPACKED_BYTES, MAX_UNPACKED_VALUES } from '../src/core/sync.mjs';

const wrap = (raw, claimed) => ({ packed: PACK_FORMAT, workouts: 'packed', bytes: claimed, z: gzipSync(raw).toString('base64') });

test('a copy claiming 36 MB (the tiny-arrays bomb) is refused before any work', async () => {
  const raw = Buffer.from('[' + '[],'.repeat(2_000_000) + '[]]');
  const t = Date.now();
  await assert.rejects(() => unpackData(wrap(raw, 36_000_000)), /too_big_unpacked/);
  assert.ok(Date.now() - t < 1500);
});
test('a copy that claims little but unpacks past 16 MB is refused', async () => {
  const raw = Buffer.from('[' + '0,'.repeat(8_500_000) + '0]');
  await assert.rejects(() => unpackData(wrap(raw, 900_000)), /too_big_unpacked/);
});
test('tiny-array bomb under the byte cap is refused by the value count, fast', async () => {
  const raw = Buffer.from('[' + '[],'.repeat(1_900_000) + '[]]'); // 7.6 MB, 1.9M arrays
  const t = Date.now();
  await assert.rejects(() => unpackData(wrap(raw, 7_600_000)), /too_big_unpacked/);
  assert.ok(Date.now() - t < 2000);
});
test('limits: 16 MB and 200,000 values; a 3.7 MB account (1500 workouts) and 2.5 MB round-trip', async () => {
  assert.equal(MAX_UNPACKED_BYTES, 16_000_000); assert.equal(MAX_UNPACKED_VALUES, 200_000);
  const mk = (n) => ({ w: Array.from({ length: n }, (_, i) => ({ id: 'w' + i, ex: Array.from({ length: 6 }, (_, e) => ({ id: 'e' + e, sets: Array.from({ length: 4 }, (_, s) => ({ id: 's' + s, kg: 40 + s, reps: 8, done: true, note: 'abcdefghij'.repeat(5), t: 'normal', rpe: null })) })) })) });
  for (const n of [1000, 1500]) { const d = mk(n); assert.ok(JSON.stringify(d).length > (n === 1000 ? 2_000_000 : 3_000_000)); assert.deepEqual(await unpackData(await packData(d)), d); }
});
test('migration 043: trigger on change of data only, 16 MB / 60x octets, tolerant of missing fields, rerunnable', () => {
  const sql = readFileSync(new URL('../supabase/migrations/043_packed_ratio.sql', import.meta.url), 'utf8');
  assert.match(sql, /16000000/); assert.match(sql, /60 \* greatest\(octet_length/); assert.match(sql, /create or replace function/); assert.match(sql, /drop trigger if exists/);
  assert.match(sql, /new\.data is not distinct from old\.data then return new/);
  assert.match(sql, /coalesce\(jsonb_typeof\(new\.data -> 'bytes'\) = 'number', false\)/); assert.match(sql, /coalesce\(jsonb_typeof\(new\.data -> 'z'\) = 'string', false\)/);
});
