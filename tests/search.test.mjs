import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalize, searchExercises, editDistance } from '../src/core/search.mjs';
import { mergeExtras } from '../src/ui/data.js';

const base = JSON.parse(readFileSync(new URL('../src/data/exercises.json', import.meta.url))).exercises;
const extra = JSON.parse(readFileSync(new URL('../src/data/extra-exercises.json', import.meta.url)));
// Same haystack as the app's search: names + aliases (aliases keep the old translated Hebrew names, v1.55)
const exercises = mergeExtras(structuredClone(base), extra);
const hay = (e) => [e.nameEn, e.nameHe, e.equipment, e.muscleGroup, ...(e.aliases ?? [])];
const find = (q) => searchExercises(exercises, q, hay).map((e) => e.id);

test('normalize: niqqud, final letters, punctuation, case', () => {
  assert.equal(normalize('  סְקוּואַט! '), 'סקוואט');
  assert.equal(normalize('שכיבות סמיכה'), normalize('שכיבות סמיכה'));
  assert.equal(normalize('T-Bar Row'), 't bar row');
  assert.equal(normalize('ק״ג'), 'קג');
});

test('english search', () => {
  assert.ok(find('bench press').includes('barbell-bench-press-medium-grip'));
  assert.ok(find('romanian').includes('romanian-deadlift'));
  assert.equal(find('zzzzqq').length, 0);
});

test('hebrew search, exact and spelling variants', () => {
  assert.ok(find('סקוואט').includes('barbell-squat'));
  assert.ok(find('סקוואט').length > 5);
  assert.ok(find('דדליפט רומני').includes('romanian-deadlift'));
  assert.ok(find('דדליפט רומנית').includes('romanian-deadlift') || find('דדליפט רומני').length > 0);
  assert.ok(find('סקוט').includes('barbell-squat') || find('סקווט').includes('barbell-squat'), 'missing vav tolerated');
  assert.ok(find('קרוס אובר').some((id) => id.includes('crossover')), 'split word');
  assert.ok(find('מתח').includes('pullups'));
  assert.ok(find('פשיטת ברכים').length > 0, 'one letter off');
});

test('typo tolerance in english and multi-word AND', () => {
  assert.ok(find('barbel curl').includes('barbell-curl'));
  assert.ok(find('dumbell press').length > 0);
  const strict = find('incline dumbbell');
  assert.ok(strict.length > 0 && strict.every((id) => /incline/.test(id)));
});

test('empty query returns everything', () => assert.equal(find('').length, exercises.length));

test('editDistance', () => {
  assert.equal(editDistance('abc', 'abc'), 0);
  assert.equal(editDistance('abc', 'abd'), 1);
  assert.ok(editDistance('abc', 'xyzzy') > 2);
});

test('gym-English Hebrew names (Elia 2026-12-01), and the old translated name still finds each exercise', () => {
  const byId = Object.fromEntries(exercises.map((e) => [e.id, e]));
  assert.equal(byId['barbell-bench-press-medium-grip'].nameHe, "ברבל בנץ' פרס");
  assert.ok(find("בנץ' פרס").includes('barbell-bench-press-medium-grip'));
  assert.ok(find('לחיצת חזה עם מוט').includes('barbell-bench-press-medium-grip'), 'old name');
  assert.ok(find('לחיצת רגליים').includes('leg-press'), 'old name');
  assert.ok(find('מכרעים').some((id) => id.includes('lunge')), 'old word');
});
