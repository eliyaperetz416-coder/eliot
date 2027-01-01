import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isMixed } from '../src/core/mixcheck.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('a mix is only two known builds that differ', () => {
  assert.equal(isMixed('aaa', 'bbb'), true);
  for (const [a, b] of [['aaa', 'aaa'], ['aaa', ''], ['', 'bbb'], ['dev', 'bbb'], ['aaa', 'dev']]) assert.equal(isMixed(a, b), false, `${a}/${b}`);
});

test('the code, the styles and sw.js carry the same build (npm run stamp)', () => {
  const sw = read('sw.js').match(/const BUILD = '([^']+)'/)[1];
  assert.equal(read('src/build.js').match(/export const BUILD = '([^']+)'/)[1], sw);
  assert.equal(read('src/styles/components.css').match(/--dg-build: "([^"]+)"/)[1], sw);
});
