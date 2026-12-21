// Security nightly 2026-12-21 (B): migration 047 keeps the audit log bounded. Checks the migration text; the behaviour was run on a lab Postgres.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const sql = readFileSync(new URL('../supabase/migrations/047_audit_budget.sql', import.meta.url), 'utf8');
test('047: audit budget, global guard, honeypot exemption', () => {
  assert.match(sql, />= lim then return/);
  assert.match(sql, /reltuples[\s\S]*> 200000/);
  assert.match(sql, /''honeypot'', ''canary_key_used''\) then 200 else 20/);
});
test('047: data_new_app only for a real version, once a day; cleanup hard cap; recent clamped', () => {
  assert.match(sql, /\^\\\\d\+\\\\\.\\\\d\+\\\\\.\\\\d\+\$/);
  assert.match(sql, /action = ''data_new_app'' and at > now\(\) - interval ''1 day''/);
  assert.match(sql, /offset 200000/);
  assert.match(sql, /least\(greatest\(\(x ->> ''w''\)::numeric, 0\), 100000\)/);
  assert.match(sql, /least\(greatest\(\(x ->> ''r''\)::numeric, 0\), 3000\)/);
  assert.doesNotMatch(sql, /hc_|agenda_/);
});
