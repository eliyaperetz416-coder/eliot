import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/037_clean_chat.sql', import.meta.url), 'utf8');
test('migration 037 cleans chat text before the empty check', () => {
  assert.match(sql, /clean_chat/);
  assert.match(sql, /left\(trim\(app_private\.clean_chat\(p_body\)\), 280\)/);
  for (const c of ['\u200b', '\u202e', '\u2060', '\ufeff', '\u00ad']) assert.ok(sql.includes(c), `missing U+${c.codePointAt(0).toString(16)}`);
  assert.ok(!sql.includes('\\u000a') && !sql.includes('\\u000d'), 'line breaks must stay');
});
