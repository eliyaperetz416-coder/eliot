// Draws the pictures of the bars and handles (assets/bars/<id>.webp) from the 3D models in scripts/bar-art/scene.js.
// Only needed when a model changes. Needs three.js, which the app itself does not use:  npm i --no-save three@0.180.0
// Then:  node scripts/render-bar-art.mjs        (THREE_DIR=<folder of the three package> if it is installed elsewhere)
import { chromium } from 'playwright';
import sharp from 'sharp';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const three = process.env.THREE_DIR ?? join(root, 'node_modules/three');
const out = join(root, 'assets/bars');
mkdirSync(out, { recursive: true });

const HTML = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:transparent}</style>
<script type="importmap">{"imports":{"three":"/three/three.module.js"}}</script><script type="module" src="/scene.js"></script>`;

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => { console.error(e.message); process.exitCode = 1; });
await page.route('http://bar-art.local/**', (r) => {
  const p = new URL(r.request().url()).pathname;
  if (p === '/') return r.fulfill({ contentType: 'text/html', body: HTML });
  const file = p === '/scene.js' ? join(root, 'scripts/bar-art/scene.js') : join(three, 'build', p.replace('/three/', ''));
  return r.fulfill({ contentType: 'text/javascript', body: readFileSync(file) });
});
await page.goto('http://bar-art.local/');
await page.waitForFunction(() => window.ready, null, { timeout: 60000 });

const only = process.argv.slice(2);
const W = 480, H = 320;
for (const id of await page.evaluate(() => window.IDS)) {
  if (only.length && !only.includes(id)) continue;
  const url = await page.evaluate((id) => window.render(id), id);
  const art = await sharp(Buffer.from(url.split(',')[1], 'base64')).resize(W, H, { kernel: 'lanczos3' }).png().toBuffer();
  // a soft shadow below, so the bar sits on the tile instead of floating on it
  const alpha = await sharp(art).ensureAlpha().extractChannel(3).blur(7).linear(0.6, 0).raw().toBuffer();
  const shadow = await sharp({ create: { width: W, height: H, channels: 3, background: '#000' } }).joinChannel(alpha, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer();
  const moved = await sharp(shadow).extract({ left: 0, top: 0, width: W, height: H - 9 }).extend({ top: 9, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const info = await sharp(moved).composite([{ input: art }]).webp({ quality: 86, alphaQuality: 90, effort: 6 }).toFile(join(out, `${id}.webp`));
  console.log(id, `${Math.round(info.size / 1024)} KB`);
}
await browser.close();
