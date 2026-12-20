// Migration 045: join_group takes the same per-crew lock as the leader tools and makes the joiner leader if none is active.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/045_join_leave_lock.sql', import.meta.url), 'utf8');

test('045 join_group takes the lead lock before the join lock', () => {
  assert.ok(sql.includes("hashtext(''lead:'' || g.id::text)"));
  assert.ok(sql.indexOf("''lead:''") < sql.indexOf("''join:''", sql.indexOf("fix1")));
});
test('045 joiner becomes leader when no active leader, and heal is guarded', () => {
  assert.ok(sql.includes('not exists (select 1 from public.members x where x.group_id = g.id and x.active and x.is_leader)'));
  assert.ok(/update public\.members m set is_leader = true[\s\S]*not exists/.test(sql));
});
test('045 is safe to run twice and touches no other apps', () => {
  assert.ok(sql.includes("position('''lead:''' in def) = 0"));
  assert.ok(!/hc_|agenda_/.test(sql));
});
