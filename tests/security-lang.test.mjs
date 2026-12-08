// Security round 2026-12-08: an unknown saved language must never stop the app from opening.
import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateSettings } from '../src/core/settings.mjs';

test('an unknown saved language is dropped', () => {
  for (const bad of ['fr', '', 0, {}, ['he'], '__proto__']) assert.equal(migrateSettings({ lang: bad }).lang ?? null, null, String(bad));
  assert.equal(migrateSettings({ lang: 'he' }).lang, 'he');
  assert.equal(migrateSettings({ lang: 'en' }).lang, 'en');
});
