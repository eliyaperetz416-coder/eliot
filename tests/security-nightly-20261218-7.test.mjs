import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const m = readFileSync(new URL('../supabase/migrations/044_marks_need_a_letter.sql', import.meta.url), 'utf8');
test('migration 044 ignores combining marks in the visible-character test', () => {
  assert.match(m, /OUR DESIGN/);
  assert.match(m, /STACKED on migration 042/);
  assert.match(m, /select case when regexp_replace\(c, '\[\\u0300-\\u036f/);
  for (const r of ['\\u0483-\\u0489', '\\u0591-\\u05bd', '\\u0e31', '\\u0e47-\\u0e4e', '\\u093a-\\u093c', '\\U0001d165']) assert.ok(m.includes(r), `missing ${r}`);
  assert.match(m, /'g'\) ~ '\[\[:alnum:\]/);
  assert.match(m, /then c else ''/);
});
test('migration 044 keeps the 042 removal list and rebuilds clean_chat with create or replace', () => {
  const p = readFileSync(new URL('../supabase/migrations/042_visible_text.sql', import.meta.url), 'utf8');
  const rem = (s) => s.match(/regexp_replace\(coalesce\(p, ''\), '(\[[^']*\])'/)[1];
  assert.equal(rem(m), rem(p));
  assert.match(m, /create or replace function app_private\.clean_chat/);
});
test('migration 044: create_group and join_group refuse an empty nick_key (bad_nick), safe to run twice', () => {
  assert.match(m, /nick_key\(nick\) = ''/);
  assert.match(m, /public\.create_group\(text, text, text, text\)/);
  assert.match(m, /public\.join_group\(text, text, text\)/);
  assert.match(m, /position\(fix in def\) > 0 then continue/);
});
