import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const m = readFileSync(new URL('../supabase/migrations/048_lookalike_invisible_nicks.sql', import.meta.url), 'utf8');
test('migration 048 strips private use, FFF0-FFF8, non-characters and unassigned code points in clean_chat', () => {
  assert.match(m, /OUR DESIGN/);
  assert.match(m, /pg_get_functiondef\('app_private\.clean_chat\(text\)'::regprocedure\)/);
  for (const r of ['\\ufff0-\\ufffc', '\\ue000-\\uf8ff', '\\U000f0000-\\U0010ffff', '\\U00000378-\\U00000379', '\\U0000fdd0-\\U0000fdef']) assert.ok(m.includes(r), `missing ${r}`);
  assert.match(m, /position\('\\U000f0000' in def\) > 0 then return/);
});
test('migration 048 nick_key removes every mark and maps dotless i / IPA g, from the live definition, twice-safe', () => {
  assert.match(m, /pg_get_functiondef\('app_private\.nick_key\(text\)'::regprocedure\)/);
  for (const r of ['\\U0000064b-\\U0000065f', '\\U00000e31', '\\U00000483-\\U00000489', '\\U00001ab0-\\U00001ace', '\\U000020d0-\\U000020f0', '\\U0000fe20-\\U0000fe2f']) assert.ok(m.includes(r), `missing ${r}`);
  assert.ok(m.includes('ıɡ') && m.includes('oipvkig'));
  assert.doesNotMatch(m, /public\.(join|create)_group/);
});
