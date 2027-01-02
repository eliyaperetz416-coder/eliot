import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WAR, WAR_SITE, WAR_PHONES, warSeen, markWarSeen } from '../src/core/war.mjs';

const dict = (l) => JSON.parse(readFileSync(`src/data/i18n/${l}.json`, 'utf8'));

test('the emergency screen is off unless switched on, and links only to the Home Front Command', () => {
  assert.equal(WAR, false);
  assert.equal(new URL(WAR_SITE).hostname, 'www.oref.org.il');
  assert.deepEqual(WAR_PHONES.map(([, n]) => n), ['104', '101', '100', '102']);
});

test('"continue" is remembered for the visit only, and a phone without storage still works', () => {
  const m = new Map();
  const box = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  assert.equal(warSeen(box), false);
  markWarSeen(box);
  assert.equal(warSeen(box), true);
  markWarSeen(box, false);
  assert.equal(warSeen(box), false);
  const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
  assert.equal(warSeen(broken), false);
  markWarSeen(broken);
});

test('every emergency text exists in both languages', () => {
  const keys = Object.keys(dict('he')).filter((k) => k.startsWith('war.'));
  assert.equal(keys.length, 11);
  assert.deepEqual(Object.keys(dict('en')).filter((k) => k.startsWith('war.')), keys);
});
