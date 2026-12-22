import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const m = readFileSync(new URL('../supabase/migrations/050_message_member_index_atomic_throttle.sql', import.meta.url), 'utf8');
test('migration 050 indexes messages.member_id (partial, plain, twice-safe)', () => {
  assert.match(m, /OUR DESIGN/);
  assert.match(m, /create index if not exists messages_member_id on public\.messages \(member_id\) where member_id is not null;/);
  assert.doesNotMatch(m, /create index concurrently/i);
});
test('migration 050 makes the post_message throttle one atomic UPDATE, rebuilt from the live definition', () => {
  assert.match(m, /pg_get_functiondef\('public\.post_message\(text,text,text\)'::regprocedure\)/);
  assert.ok(m.includes("where id = m.id and (last_post_at is null or last_post_at <= now() - interval ''1500 milliseconds'')"));
  assert.ok(m.includes("if not found then raise exception ''too_fast''"));
  assert.doesNotMatch(m, /hc_|agenda_/);
});
