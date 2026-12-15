import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, GAME_PARTS, migrateSettings } from '../src/core/settings.mjs';

test('every game part is shown by default', () => {
  for (const k of GAME_PARTS) assert.equal(DEFAULT_SETTINGS[k], true);
  const s = migrateSettings({});
  for (const k of GAME_PARTS) assert.equal(s[k], true);
});

test('a hidden part stays hidden after loading', () => {
  const s = migrateSettings({ schemaVersion: 3, showQuests: false, showStreak: false });
  assert.equal(s.showQuests, false); assert.equal(s.showStreak, false);
  assert.equal(s.showLevel, true); assert.equal(s.showDrachmas, true);
});

test('a bad saved value (from a backup) is dropped, not trusted', () => {
  const s = migrateSettings({ schemaVersion: 3, showLevel: 'no', showDrachmas: { x: 1 }, showQuests: 0, showStreak: null });
  for (const k of GAME_PARTS) assert.equal(s[k], true);
});

test('stretches after a workout are off by default; a bad saved value is dropped', () => {
  assert.equal(DEFAULT_SETTINGS.stretchAfter, false);
  assert.equal(migrateSettings({}).stretchAfter, false);
  assert.equal(migrateSettings({ schemaVersion: 3, stretchAfter: true }).stretchAfter, true);
  assert.equal(migrateSettings({ schemaVersion: 3, stretchAfter: 'yes' }).stretchAfter, false);
});
