import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_SYNC_BYTES } from '../src/core/sync.mjs';

const sql = readFileSync(new URL('../supabase/migrations/039_data_bytes_plausible.sql', import.meta.url), 'utf8');
test('migration 039 bounds the claimed size by the stored size and by the app limit', () => {
  assert.match(sql, /least\(\(d ->> 'bytes'\)::numeric, 800000, octet_length\(d::text\) \* 60\)/);
  assert.ok(sql.includes(String(MAX_SYNC_BYTES)), '039 must use the app limit MAX_SYNC_BYTES');
});
