// A phone notification for a new version (Elia, 24.12): who is asked, and what the server is told.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shouldAskUpdatePush, updatePushLang, migrateSettings } from '../src/core/settings.mjs';

const ok = { signedIn: true, permission: 'granted', choice: undefined, kinds: { rest: true, morning: false }, busy: false };

test('asked only signed in, with notifications allowed and on, never answered, and nothing else going on', () => {
  assert.equal(shouldAskUpdatePush(ok), true);
  for (const change of [{ signedIn: false }, { permission: 'default' }, { permission: 'denied' }, { choice: false }, { choice: true }, { kinds: { rest: false, morning: false } }, { busy: true }]) {
    assert.equal(shouldAskUpdatePush({ ...ok, ...change }), false, JSON.stringify(change));
  }
});

test('the server gets a language only after a yes', () => {
  assert.equal(updatePushLang(true, 'he'), 'he');
  assert.equal(updatePushLang(true, 'en'), 'en');
  assert.equal(updatePushLang(false, 'he'), null);
  assert.equal(updatePushLang(undefined, 'he'), null);
});

test('a bad saved answer counts as never asked', () => {
  for (const bad of ['yes', 1, null, {}]) assert.equal('updatePush' in migrateSettings({ updatePush: bad }), false);
  assert.equal(migrateSettings({ updatePush: true }).updatePush, true);
  assert.equal(migrateSettings({}).updatePush, undefined);
});

test('the database change and the sender agree on the tag', () => {
  const sql = readFileSync(new URL('../supabase/migrations/053_update_push.sql', import.meta.url), 'utf8');
  const fn = readFileSync(new URL('../supabase/functions/rest-push/index.ts', import.meta.url), 'utf8');
  assert.match(sql, /'tag', 'update'/);
  assert.match(fn, /TAGS = new Set\(\[[^\]]*"update"/);
  assert.match(sql, /revoke all on function app_private\.announce_update\(text\) from public, anon, authenticated/);
});
