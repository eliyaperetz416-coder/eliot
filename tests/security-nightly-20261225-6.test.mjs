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
