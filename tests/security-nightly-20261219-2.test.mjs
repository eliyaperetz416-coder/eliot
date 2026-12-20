// Migration 046: a crew's member rows (active + inactive) are capped and old inactive rows are cleaned up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/046_member_rows_cap.sql', import.meta.url), 'utf8');
const en = JSON.parse(readFileSync(new URL('../src/data/i18n/en.json', import.meta.url), 'utf8'));
const he = JSON.parse(readFileSync(new URL('../src/data/i18n/he.json', import.meta.url), 'utf8'));

test('046 join_group prunes old inactive rows, then refuses at 100 total rows', () => {
  assert.ok(sql.includes("delete from public.members where group_id = g.id and not active and last_seen_at < now() - interval ''30 days''"));
  assert.ok(sql.includes("count(*) from public.members where group_id = g.id) >= 100 then raise exception ''too_many_joins''"));
  assert.ok(sql.indexOf('delete from public.members where group_id') < sql.indexOf("raise exception ''too_many_joins''"));
});
test('046 daily cleanup deletes only old inactive members, before the early return', () => {
  assert.ok(sql.includes("delete from public.members where not active and last_seen_at < now() - interval ''30 days'' and joined_at < now() - interval ''30 days''"));
  assert.ok(sql.indexOf('add || hook') > 0);
});
test('046 is safe to run twice, stacked on 045, touches no other apps', () => {
  assert.ok(sql.includes("position('too_many_joins' in def) = 0"));
  assert.ok(sql.includes("position('OUR DESIGN 046' in def) = 0"));
  assert.ok(/STACKED on 045/.test(sql));
  assert.ok(!/hc_|agenda_/.test(sql));
});
test('the new error has Hebrew and English text', () => {
  assert.ok(en['crew.err.too_many_joins'] && he['crew.err.too_many_joins']);
});
