// Security audit 28.11 (Cloudflare security-audit skill, quick run): fixes that are pure logic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tierInk } from '../src/core/themes.mjs';
import { TIER_COLORS } from '../src/core/ranks.mjs';
import { validData } from '../src/core/backup.mjs';

test('a made-up tier from a crew member (constructor, __proto__ ...) never throws and falls back to plain text', () => {
  for (const tier of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf', 'nosuch']) {
    assert.equal(tierInk(TIER_COLORS[tier], 'dark'), 'inherit', tier);
  }
  assert.match(tierInk(TIER_COLORS.gold, 'dark'), /^#[0-9a-f]{6}$/i);
  assert.equal(tierInk(null, 'dark'), 'inherit');
  assert.equal(tierInk('red', 'dark'), 'inherit');
});

test('validData refuses a crew seat that is not ours and custom ids that every object already has', () => {
  const base = { workouts: [], custom: [] };
  assert.equal(validData({ ...base, crew: null }), true);
  assert.equal(validData({ ...base, crew: { token: 'a'.repeat(64), code: 'ABCDEFGH' } }), true);
  assert.equal(validData({ ...base, crew: { token: 'short' } }), false);
  assert.equal(validData({ ...base, crew: 'x' }), false);
  assert.equal(validData({ ...base, crew: [] }), false);
  for (const id of ['__proto__', 'constructor', 'prototype']) assert.equal(validData({ ...base, custom: [{ id }] }), false, id);
  assert.equal(validData({ ...base, custom: [{ id: 'custom-1' }] }), true);
});
