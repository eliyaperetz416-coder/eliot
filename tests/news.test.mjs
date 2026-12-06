// v1.56 (Elia 06.12): "What's new" shows the latest update. Every release adds its entry to src/data/news.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APP_VERSION } from '../src/version.js';

const news = JSON.parse(readFileSync(new URL('../src/data/news.json', import.meta.url), 'utf8'));

test('the newest news entry is this version (add one in src/data/news.json for every release)', () => {
  assert.equal(news[0].v, APP_VERSION);
});

test('every entry has a version, and the same number of Hebrew and English lines, none empty', () => {
  const seen = new Set();
  for (const e of news) {
    assert.match(e.v, /^\d+\.\d+\.\d+$/);
    assert.ok(!seen.has(e.v), `${e.v} twice`); seen.add(e.v);
    assert.ok(e.he.length > 0 && e.he.length === e.en.length, `${e.v}: ${e.he.length} he / ${e.en.length} en`);
    for (const s of [...e.he, ...e.en]) assert.ok(typeof s === 'string' && s.trim().length > 5, `${e.v}: empty line`);
  }
});

test('newest first', () => {
  const n = (v) => v.split('.').reduce((a, x) => a * 1000 + Number(x), 0);
  for (let i = 1; i < news.length; i++) assert.ok(n(news[i - 1].v) > n(news[i].v), `${news[i - 1].v} before ${news[i].v}`);
});

test('the service worker answers a page that asks what is in a waiting update', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /'NEWS\?'/);
  assert.match(sw, /src\/data\/news\.json/);
});
