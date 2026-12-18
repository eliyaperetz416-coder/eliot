// Nightly 2026-12-18: user_data.app_version must be capped (migration 041).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APP_VERSION } from '../src/version.js';

const sql = readFileSync(new URL('../supabase/migrations/041_app_version_cap.sql', import.meta.url), 'utf8');

test('041 caps app_version with a CHECK (not valid) and is rerunnable', () => {
  assert.match(sql, /user_data_app_version_len[\s\S]*length\(app_version\) <= 20\) not valid/);
  assert.match(sql, /if not exists \(select 1 from pg_constraint/);
});
test('041 bounds app_version in the audit and history triggers', () => {
  assert.match(sql, /'to', left\(new\.app_version, 20\)/);
  assert.match(sql, /'from', left\(old\.app_version, 20\)/);
  assert.match(sql, /old\.data, left\(old\.app_version, 20\)/);
});
test('the real app version fits the cap', () => {
  assert.ok(APP_VERSION.length <= 20);
});
test('041 also caps consent_version with a CHECK (not valid)', () => {
  assert.match(sql, /user_data_consent_version_len[\s\S]*length\(consent_version\) <= 20\) not valid/);
  const pv = /PRIVACY_VERSION = '([^']+)'/.exec(readFileSync(new URL('../src/ui/privacy.js', import.meta.url), 'utf8'))[1];
  assert.ok(pv.length <= 20);
});
