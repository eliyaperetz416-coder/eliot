import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { unpackData, packData, PACK_FORMAT, MAX_UNPACKED_BYTES } from '../src/core/sync.mjs';

const wrap = (raw, claimed) => ({ packed: PACK_FORMAT, workouts: 'packed', bytes: claimed, z: gzipSync(raw).toString('base64') });

test('a copy claiming 36 MB (the tiny-arrays bomb) is refused before any work', async () => {
  const raw = Buffer.from('[' + '[],'.repeat(2_000_000) + '[]]');
  const t = Date.now();
  await assert.rejects(() => unpackData(wrap(raw, 36_000_000)), /too_big_unpacked/);
  assert.ok(Date.now() - t < 1500);
});
test('a copy that claims little but unpacks past 2 MB is refused', async () => {
  const raw = Buffer.from('[' + '[],'.repeat(1_000_000) + '[]]');
  await assert.rejects(() => unpackData(wrap(raw, 900_000)), /too_big_unpacked/);
});
test('the cap is 2 MB and a big real account (the full 800 KB app limit) still round-trips', async () => {
  assert.equal(MAX_UNPACKED_BYTES, 2_000_000);
  const data = { w: Array.from({ length: 40000 }, (_, i) => ({ id: i, note: 'n' + (i % 97) })) };
  assert.ok(JSON.stringify(data).length > 700_000);
  assert.deepEqual(await unpackData(await packData(data)), data);
});
test('migration 043 rejects bytes above 1 MB or above 60x the stored z, and is rerunnable', () => {
  const sql = readFileSync(new URL('../supabase/migrations/043_packed_ratio.sql', import.meta.url), 'utf8');
  assert.match(sql, /1000000/); assert.match(sql, /60 \* greatest/); assert.match(sql, /not exists \(select 1 from pg_constraint/);
});
