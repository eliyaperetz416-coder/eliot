// Security nightly 2026-12-25 (6): a friend's plan day name has no invisible or direction characters.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planRows } from '../src/core/crew.mjs';

test('planRows removes direction and invisible characters from day names', () => {
  const rows = planRows({ days: { 1: [{ k: 'workout', n: 'Legs\u202eYEKNOM\u200b' }, { k: 'activity', n: 'a\nb\u2066c' }] } }, '2026-12-25');
  assert.deepEqual(rows[1].items.map((i) => i.name), ['LegsYEKNOM', 'a bc']);
});

test('migration 053 cleans the name on the server and in stored plans', () => {
  const sql = readFileSync(new URL('../supabase/migrations/053_plan_name_chars.sql', import.meta.url), 'utf8');
  assert.match(sql, /app_private\.clean_chat/);
  assert.match(sql, /execute replace\(def, old, 'app_private\.clean_plan_name/);
  assert.match(sql, /update public\.members m set plan = c\.plan/);
});

test('emoji stay whole; loose joiners go; tab / U+2028 / U+0085 become a space', () => {
  const name = (n) => planRows({ days: { 1: [{ k: 'workout', n }] } }, '2026-12-25')[1].items[0].name;
  for (const ok of ['🏋️‍♂️', '👨‍👩‍👧 ❤️', '🧑🏽‍🤝‍🧑🏿', '🏳️‍🌈', '1️⃣ #️⃣']) assert.equal(name(ok), ok);
  assert.equal(name('a\u200db\ufe0fc 💪\u200d \u200d💪 1\ufe0f'), 'abc 💪 💪 1');
  assert.equal(name('❤️\ufe0f\ufe0f'), '❤️');
  assert.equal(name('a\tb\u2028c\u0085d\u2029e'), 'a b c d e');
});
