import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setDictionaries, setGender, setLanguage, t } from '../src/core/i18n.mjs';

const load = (f) => JSON.parse(fs.readFileSync(new URL(`../src/data/i18n/${f}.json`, import.meta.url)));
setDictionaries({ en: load('en'), he: load('he'), 'he-f': load('he-f') });

test('one of something never reads as a plural (23.12): "1 sets", "1 exercises", "1 reps", "1 minutes"', () => {
  setLanguage('en'); setGender('m');
  for (const k of ['fin.filled', 'fin.markFilled', 'share.count', 'wod.minutes.say', 'wod.score.reps']) {
    assert.doesNotMatch(t(k, { n: 1 }), /\b1 (sets|exercises|reps|minutes)\b|1 sets have/, `${k} for 1: ${t(k, { n: 1 })}`);
    assert.match(t(k, { n: 3 }), /3/, k);
  }
  assert.equal(t('share.count', { n: 1 }), '1 exercise');
  assert.equal(t('wod.minutes.say', { n: 1 }), '1 minute gone');
  setLanguage('he');
  for (const k of ['share.count', 'wod.minutes.say', 'wod.score.reps']) {
    assert.doesNotMatch(t(k, { n: 1 }), /\b1\b/, `${k} for 1: ${t(k, { n: 1 })}`);
    assert.match(t(k, { n: 5 }), /5/, k);
  }
  assert.equal(t('share.count', { n: 1 }), 'תרגיל אחד');
  assert.equal(t('share.count', { n: 2 }), 'שני תרגילים');
  assert.match(t('fin.filled', { n: 1 }), /לסט אחד/);
  assert.match(t('fin.markFilled', { n: 1 }), /\(1\)/, 'the same wording for any count, in he and he-f');
  setGender('f');
  assert.match(t('fin.markFilled', { n: 1 }), /סמני/);
  setGender('m'); setLanguage('en');
});
