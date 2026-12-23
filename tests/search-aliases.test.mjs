import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { searchExercises } from '../src/core/search.mjs';

const base = JSON.parse(fs.readFileSync(new URL('../src/data/exercises.json', import.meta.url))).exercises;
const extra = JSON.parse(fs.readFileSync(new URL('../src/data/extra-exercises.json', import.meta.url)));
const have = new Set(base.map((e) => e.id));
const all = [...base, ...extra.exercises.filter((e) => !have.has(e.id))];
for (const e of all) { const a = extra.aliases?.[e.id]; if (a) e.aliases = a; }
const find = (q) => searchExercises(all, q, (ex) => [ex.nameEn, ex.nameHe, ...(ex.aliases ?? [])]);

test('gym slang and the common Hebrew spellings find the right exercise first (23.12)', () => {
  const want = { 'סקווט': 'barbell-squat', rdl: 'romanian-deadlift', ohp: 'standing-military-press', 'pec deck': 'butterfly', bulgarian: 'split-squat-with-dumbbells', 'טרפז': 'barbell-shrug', 'ab wheel': 'barbell-ab-rollout' };
  for (const [q, id] of Object.entries(want)) assert.equal(find(q)[0]?.id, id, `search "${q}"`);
});
test('every alias points at an exercise that exists', () => {
  const ids = new Set(all.map((e) => e.id));
  for (const id of Object.keys(extra.aliases)) assert.ok(ids.has(id), id);
});
