import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const m = readFileSync(new URL('../supabase/migrations/042_visible_text.sql', import.meta.url), 'utf8');
test('migration 042 removes the missing invisible characters', () => {
  for (const c of ['\\u180b-\\u180f', '\\u070f', '\\U0001bca0-\\U0001bca3', '\\U00013430-\\U00013438', '\\u0600-\\u0605', '\\u06dd', '\\u08e2']) assert.ok(m.includes(c), `missing ${c}`);
  assert.ok(!m.includes('\\u000a') && !m.includes('\\u000d'), 'line breaks must stay');
});
test('migration 042 requires one visible character (letters, digits, punctuation, symbols, emoji)', () => {
  assert.match(m, /\[\[:alnum:\]/);
  assert.match(m, /then c else ''/);
  for (const r of ['\\u05ff', '\\u2100-\\u2bff', '\\U00010000-\\U000134ff']) assert.ok(m.includes(r), `missing ${r}`);
  assert.match(m, /OUR DESIGN/);
});
