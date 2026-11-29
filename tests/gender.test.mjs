// "How do you identify?" (v1.53): feminine Hebrew for "woman", a fixed balanced mix for "prefer not to say". OUR DESIGN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setDictionaries, setGender, setLanguage, t } from '../src/core/i18n.mjs';
import { identityOf, sexOf, validateProfile, makeProfile } from '../src/core/profile.mjs';

const load = (n) => JSON.parse(readFileSync(new URL(`../src/data/i18n/${n}.json`, import.meta.url), 'utf8'));
const he = load('he'), en = load('en'), hef = load('he-f');

test('every feminine override has a Hebrew original, keeps its {placeholders} and differs from it', () => {
  for (const [k, v] of Object.entries(hef)) {
    assert.ok(k in he, `he-f key ${k} not in he.json`);
    assert.notEqual(v, he[k], k);
    const ph = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    assert.equal(ph(v), ph(he[k]), `placeholders ${k}`);
  }
});

test('man: masculine; woman: feminine; English never changes', () => {
  setDictionaries({ he, en, 'he-f': hef });
  setLanguage('he');
  setGender('m'); assert.equal(t('home.start'), he['home.start']);
  setGender('f'); assert.equal(t('home.start'), hef['home.start']);
  assert.equal(t('cmp.next', { kg: 5, name: 'X' }), 'עוד 5 ק"ג ותגיעי לX');
  assert.equal(t('app.name'), he['app.name']); // no override: the shared text
  setLanguage('en'); assert.equal(t('home.start'), en['home.start']);
  setGender('m'); setLanguage('he');
});

test('prefer not to say: about half feminine, and the same string always gets the same form', () => {
  setDictionaries({ he, en, 'he-f': hef });
  setLanguage('he'); setGender('x');
  const keys = Object.keys(hef);
  const fem = keys.filter((k) => t(k) === hef[k]).length;
  assert.ok(Math.abs(fem - keys.length / 2) <= 1, `${fem} of ${keys.length}`);
  const first = keys.map((k) => t(k));
  setDictionaries({ he, en, 'he-f': hef });
  assert.deepEqual(keys.map((k) => t(k)), first);
  setGender('m');
});

test('identity: the curve stays man/woman, "prefer not" is calculated like a man', () => {
  assert.equal(sexOf('f'), 'f'); assert.equal(sexOf('m'), 'm'); assert.equal(sexOf('x'), 'm');
  assert.equal(identityOf({ sex: 'f' }), 'f'); // older profiles: no identity yet
  assert.equal(identityOf({ sex: 'm', identity: 'x' }), 'x');
  assert.equal(identityOf(null), 'm');
});

test('feminine overrides change whole words only, word for word', () => {
  for (const [k, v] of Object.entries(hef)) assert.equal(v.split(/\s+/).length, he[k].split(/\s+/).length, k);
  assert.equal(hef['ob.check.failed'], 'לא הצלחנו לבדוק את החשבון. בדקי חיבור ונסי שוב.');
});
