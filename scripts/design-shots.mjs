// Design review shots (design thread): a fresh user, then one with a workout, in Hebrew, 390x844 @2x.
// node scripts/design-shots.mjs <outDir> [theme=dark] [lang=he]  — uses the test server and the fake Supabase.
import { chromium } from 'playwright';
import { serve } from '../tests/serve.mjs';
import { installFakeSupabase } from '../tests/fake-supabase.mjs';
const [, , out = '/tmp/shots', theme = 'dark', lang = 'he'] = process.argv;
const server = await serve(0); const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium' });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: lang === 'he' ? 'he-IL' : 'en-US', hasTouch: true });
await installFakeSupabase(ctx);
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('pageerror:', e.message));
const shot = async (name, full = false) => { await page.waitForTimeout(1100); await page.screenshot({ path: `${out}/${name}.png`, fullPage: full }); };
await page.goto(base); await page.waitForSelector('html[data-ready="1"] #google');
await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(800); await page.waitForSelector('html[data-ready="1"] #google');
await shot('00-signin');
await page.check('#consent'); await page.click('#google'); await page.waitForSelector('#ob-name');
await page.fill('#ob-name', 'Elia'); await page.click('.seg button >> nth=0'); await page.fill('#ob-weight', '82'); await page.fill('#ob-age', '30');
await page.click('.ob-actions .btn-primary'); await page.waitForSelector('.ob-goal'); await page.click('.ob-actions .btn-primary');
for (let i = 0; i < 5 && !(await page.locator('.tour-list').count()); i++) { await page.waitForTimeout(600); const g = page.locator('.ob-actions .btn-ghost'); if (await g.count()) await g.first().click(); }
await page.click('.ob-actions .btn-primary'); await page.waitForSelector('.tabbar');
await page.evaluate(async (th) => { const s = await import('./src/ui/storage.js'); await s.updateSettings({ theme: th }); }, theme);
const routes = ['workout', 'workouts', 'ranks', 'crew', 'profile'];
for (const r of routes) { await page.goto(`${base}#/${r}`); await shot(`10-new-${r}`); }
// one workout: bench, squat, deadlift
await page.goto(`${base}#/workout`);
await page.click('.choose-other'); await page.waitForSelector('.sheet .row');
await page.locator('.sheet .row', { hasText: /Empty workout|אימון ריק/ }).click();
const add = async (q) => { await page.waitForSelector('.sheet .pick-row'); await page.fill('.picker .search-input', q); await page.waitForTimeout(350); await page.locator('.picker .pick-row').first().click(); await page.click('.pick-footer .btn'); await page.waitForTimeout(200); };
const log = async (i, w, r) => { const card = page.locator('.ent-card').nth(i); if (!(await card.locator('.set-row').count())) { await card.locator('.ent-row').click(); await card.locator('.set-row').first().waitFor(); } const row = card.locator('.set-row').first(); await row.locator('.set-input').nth(0).fill(String(w)); await row.locator('.set-input').nth(1).fill(String(r)); await row.locator('.set-v').click(); await page.waitForTimeout(200); };
await add('barbell bench press'); await shot('20-live-empty'); await log(0, 100, 5); await page.waitForTimeout(1300); await shot('21-live-one-set');
if (await page.locator('.rest-mid').count()) { await page.click('.rest-mid'); await shot('21b-rest-full'); await page.click('.rf-close'); await page.waitForTimeout(400); }
await page.click('.live-actions .btn-secondary'); await add('barbell squat'); await log(1, 140, 5);
await page.click('.live-actions .btn-secondary'); await add('barbell deadlift'); await log(2, 180, 5);
await shot('22-live');
await page.click('.live-head .btn'); await page.waitForSelector('.sheet .btn-primary'); await shot('23-finish-sheet');
await page.click('.sheet .btn-primary'); await page.waitForSelector('main .stats-grid');
if (await page.waitForSelector('.rankup', { timeout: 3000 }).then(() => true, () => false)) { await shot('24-rankup'); await page.click('.rankup button'); }
await shot('25-result'); await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await shot('26-result-end');
// a second, short workout so the exercise page has a trend to draw
await page.goto(`${base}#/workout`); await page.click('.choose-other'); await page.waitForSelector('.sheet .row');
await page.locator('.sheet .row', { hasText: /Empty workout|אימון ריק/ }).click();
await add('barbell bench press'); await log(0, 105, 5);
await page.click('.live-head .btn'); await page.waitForSelector('.sheet .btn-primary'); await page.click('.sheet .btn-primary'); await page.waitForSelector('main .stats-grid');
if (await page.waitForSelector('.rankup', { timeout: 3000 }).then(() => true, () => false)) await page.click('.rankup button');
await shot('27-result-2');
for (const r of [...routes, 'exercises', 'exercise/barbell-bench-press-medium-grip', 'progress', 'settings', 'shop']) { await page.goto(`${base}#/${r}`); await shot(`30-${r.replace(/\//g, '_')}`); }
await browser.close(); server.close();
