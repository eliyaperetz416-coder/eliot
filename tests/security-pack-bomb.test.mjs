import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { packData, unpackData, PACK_FORMAT } from '../src/core/sync.mjs';

const wrap = (raw, claimed) => ({ packed: PACK_FORMAT, workouts: 'packed', bytes: claimed, z: gzipSync(raw).toString('base64') });

test('a copy that unpacks far beyond what it claims is refused', async () => {
  const bomb = Buffer.alloc(50_000_000, 0x20); // 50 MB of spaces: tiny when packed
  await assert.rejects(() => unpackData(wrap(bomb, 1234)), /too_big_unpacked/);
});
test('a copy that lies about its size by a little is refused when it is far over', async () => {
  const raw = Buffer.from(JSON.stringify({ a: 'x'.repeat(5_000_000) }));
  await assert.rejects(() => unpackData(wrap(raw, 100)), /too_big_unpacked/);
});
test('a normal packed copy still round-trips', async () => {
  const data = { workouts: Array.from({ length: 3000 }, (_, i) => ({ id: i, note: 'ok'.repeat(20) })) };
  assert.deepEqual(await unpackData(await packData(data)), data);
});
