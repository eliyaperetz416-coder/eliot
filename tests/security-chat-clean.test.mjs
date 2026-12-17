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

test('migration 038 also removes tag characters, braille blank, variation selectors and the other invisibles', () => {
  const m = readFileSync(new URL('../supabase/migrations/038_clean_chat_more.sql', import.meta.url), 'utf8');
  for (const c of ['\\U000e0000-\\U000e007f', '\\u2800', '\\ufe00-\\ufe0f', '\\u034f', '\\u17b4', '\\ufffc', '\\U0001d159', '\\U000e0100-\\U000e01ef']) assert.ok(m.includes(c), `missing ${c}`);
  assert.match(m, /clean_nick/);
  assert.ok(!m.includes('\\u000a') && !m.includes('\\u000d'), 'line breaks must stay');
});
