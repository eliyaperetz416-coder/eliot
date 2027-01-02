import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const r = (p) => new URL(`../${p}`, import.meta.url);
const manifest = JSON.parse(readFileSync(r('manifest.webmanifest'), 'utf8'));

test('manifest is valid and icons exist', () => {
  for (const k of ['name', 'short_name', 'start_url', 'display', 'background_color', 'theme_color']) assert.ok(manifest[k], k);
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((i) => i.sizes === '192x192'));
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
  for (const i of manifest.icons) assert.ok(existsSync(r(i.src)), i.src);
  assert.ok(existsSync(r('assets/icons/apple-touch-icon.png')));
});

test('index.html has iOS PWA meta tags', () => {
  const html = readFileSync(r('index.html'), 'utf8');
  for (const s of ['apple-mobile-web-app-capable', 'apple-touch-icon', 'viewport-fit=cover', 'rel="manifest"']) assert.ok(html.includes(s), s);
});

test('sw.js precache is stamped and every file exists', () => {
  const sw = readFileSync(r('sw.js'), 'utf8');
  assert.doesNotMatch(sw, /const BUILD = 'dev'/, 'run npm run stamp');
  const list = JSON.parse(sw.match(/const PRECACHE = (\[[\s\S]*?\]);/)[1]);
  assert.ok(list.includes('index.html') && list.includes('offline.html'));
  for (const f of list) assert.ok(existsSync(r(f)), f);
});

test('pinch zoom stays on (accessibility) while double-tap zoom is off', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /name="viewport"/);
  assert.doesNotMatch(html, /user-scalable=no/);
  assert.doesNotMatch(html, /maximum-scale=1\b/);
  const css = readFileSync(new URL('../src/styles/base.css', import.meta.url), 'utf8');
  assert.match(css, /touch-action: manipulation/);
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.doesNotMatch(main, /gesturestart/);
});

test('a shared link has a description and a preview image (Open Graph)', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<meta name="description" content="[^"]{20,}">/);
  for (const p of ['og:title', 'og:description', 'og:image', 'og:url']) assert.match(html, new RegExp(`property="${p}" content="[^"]+"`), p);
  const img = html.match(/property="og:image" content="https:\/\/[^/]+\/([^"]+)"/)[1];
  assert.ok(existsSync(new URL(`../${img}`, import.meta.url)), img);
});

test('index.html preloads every start-up module (run npm run stamp after changing imports)', async () => {
  const { readFileSync } = await import('node:fs');
  const { preloadBlock } = await import('../scripts/preload.mjs');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const block = html.match(/<!--PRELOAD_START-->[\s\S]*?<!--PRELOAD_END-->/)?.[0];
  assert.ok(block, 'preload markers missing');
  assert.equal(block, preloadBlock(), 'modulepreload list is stale: run npm run stamp');
});

test('every @font-face file exists and is precached (headings use Heebo 800/900)', () => {
  const css = readFileSync(r('src/styles/tokens.css'), 'utf8');
  const sw = readFileSync(r('sw.js'), 'utf8');
  const list = JSON.parse(sw.match(/const PRECACHE = (\[[\s\S]*?\]);/)[1]);
  const urls = [...css.matchAll(/url\("\.\.\/\.\.\/([^"]+)"\)/g)].map((m) => m[1]);
  for (const w of [800, 900]) for (const s of ['hebrew', 'latin']) assert.ok(urls.includes(`assets/fonts/heebo-${s}-${w}-normal.woff2`), `${s} ${w}`);
  for (const f of urls) { assert.ok(existsSync(r(f)), f); assert.ok(list.includes(f), `precache ${f}`); }
});

test('the lock release takes over at once, the next one asks as usual (ACTIVATE_NOW follows LOCKED)', () => {
  const sw = readFileSync(r('sw.js'), 'utf8');
  const m = readFileSync(r('src/core/maintenance.mjs'), 'utf8');
  const locked = /export const LOCKED = true/.test(m);
  // the release that switches the emergency screen on (core/war.mjs) may also take over at once
  const war = /^export const WAR_PERIODS = .*to: null/m.test(readFileSync(r('src/core/war.mjs'), 'utf8'));
  assert.match(sw, new RegExp(`const ACTIVATE_NOW = ${!locked && war ? '(true|false)' : locked};`));
});

test('the lock screen works offline: its files and both dictionaries are precached', () => {
  const sw = readFileSync(r('sw.js'), 'utf8');
  const list = JSON.parse(sw.match(/const PRECACHE = (\[[\s\S]*?\]);/)[1]);
  for (const f of ['src/core/maintenance.mjs', 'src/ui/maintenance.js', 'src/data/i18n/he.json', 'src/data/i18n/en.json', 'src/data/i18n/he-f.json']) assert.ok(list.includes(f), f);
});
