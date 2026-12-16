// Stability probe (improvements thread, 16.12). NOT part of CI. Counts taps for the two things people do most (log a set, finish a
// workout), times a cold and a warm start on a slowed-down phone, and lists every stall (a task over 50 ms) it sees on the way.
// Run: node tests/stability.probe.mjs   (CPU_SLOW=4 for a 4x slower CPU, the default; NET=slow4g|none)
import { chromium } from 'playwright';
import { serve } from './serve.mjs';
import { installFakeSupabase } from './fake-supabase.mjs';

const CPU = Number(process.env.CPU_SLOW ?? 4);
const server = await serve(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium' });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, locale: 'en-US' });
await installFakeSupabase(ctx);
await ctx.addInitScript(() => {
  window.__taps = 0; window.__stalls = []; window.__slow = [];
  document.addEventListener('click', () => { window.__taps++; }, true);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__slow.push([e.name, Math.round(e.duration)]); }).observe({ type: 'event', durationThreshold: 16, buffered: true }); } catch { /* ignore */ }
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__stalls.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch { /* ignore */ }
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
const cdp = await ctx.newCDPSession(page);
const slow = async (on) => {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: on ? CPU : 1 });
  const net = process.env.NET === 'none' || !on ? { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 } : { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };
  await cdp.send('Network.emulateNetworkConditions', net);
};
const taps = () => page.evaluate(() => window.__taps);
const slowTaps = () => page.evaluate(() => window.__slow.splice(0).map((x) => `${x[0]} ${x[1]} ms`).join(', ') || 'none over 16 ms');
const stalls = () => page.evaluate(() => window.__stalls.splice(0));
const out = [];
const say = (k, v) => { out.push([k, v]); console.log(k.padEnd(46), v); };

// ---- onboarding once (not timed)
await page.goto(base);
await page.waitForSelector('#google');
await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(800);
await page.waitForSelector('#google');
await page.check('#consent'); await page.click('#google');
await page.waitForSelector('#ob-name');
await page.fill('#ob-name', 'Probe'); await page.click('.seg button >> nth=0');
await page.fill('#ob-weight', '80'); await page.fill('#ob-age', '30');
await page.click('.ob-actions .btn-primary'); await page.waitForSelector('.ob-goal');
await page.click('.seg button >> nth=3'); await page.click('.ob-actions .btn-primary');
await page.click('.ob-actions .btn-ghost'); await page.click('.ob-actions .btn-ghost');
await page.waitForSelector('.tour-list'); await page.click('.ob-actions .btn-primary');
await page.waitForSelector('.tabbar');

// ---- seed: ~120 workouts of history, a saved workout of 6 exercises (a heavier phone than a new one)
await page.evaluate(async () => {
  const { dbPut } = await import('./src/ui/db.js');
  const ids = ['barbell-bench-press-medium-grip', 'barbell-squat', 'barbell-deadlift', 'barbell-curl', 'dumbbell-bench-press', 'machine-bench-press'];
  const now = Date.now();
  for (let i = 0; i < 120; i++) {
    const t0 = now - (i + 1) * 2 * 86400000;
    await dbPut('workouts', { id: `probe-${i}`, schemaVersion: 1, name: 'p', startedMs: t0, endedMs: t0 + 3600000, dateKey: new Date(t0).toISOString().slice(0, 10),
      entries: ids.map((exerciseId, k) => ({ id: `e${i}-${k}`, exerciseId, supersetGroup: null, notes: '', restSec: 90, sets: [0, 1, 2].map((idx) => ({ idx, type: 'normal', weight: 40 + k * 10, reps: 8, done: true })) })),
      stats: { workingSets: 18, volume: 9000, prs: 0, durationSec: 3600 } });
  }
  await dbPut('routines', { id: 'probe-r', schemaVersion: 1, name: 'Probe day', folderId: null, notes: '', createdMs: now, updatedMs: now, entries: ids.map((exerciseId, k) => ({ id: `re${k}`, exerciseId, sets: 3, repsMin: 6, repsMax: 8, restSec: 90, weight: null, notes: '' })) });
});

// ---- 1. start-up, cold (no service worker, no cache) and warm, on a slowed phone
const start = async (label) => {
  const t0 = Date.now();
  await page.goto(base, { waitUntil: 'commit' });
  await page.waitForSelector('html[data-ready="1"] .tabbar');
  await page.waitForSelector('.today-crest .emblem svg, .today-start');
  say(`${label}: until Today is drawn`, `${Date.now() - t0} ms`);
};
await slow(true);
const c2 = await cdp.send('Network.clearBrowserCache').catch(() => {});
await ctx.clearCookies();
await start('cold (empty cache, slow 4G, CPU x' + CPU + ')');
const coldStalls = await stalls();
say('  stalls over 50 ms while starting', `${coldStalls.length}, longest ${Math.max(0, ...coldStalls.map((s) => s[1]))} ms`);
await page.waitForTimeout(1500);
await start('warm (cache + service worker)');
const warmStalls = await stalls();
say('  stalls over 50 ms while starting', `${warmStalls.length}, longest ${Math.max(0, ...warmStalls.map((s) => s[1]))} ms`);

// ---- 2. log a set in a saved workout (the first set is prefilled from last time)
await page.goto(`${base}#/routines`); await page.waitForSelector('.routine-row');
await stalls();
const t0 = await taps();
await page.locator('.routine-row .wk-play').first().click();
await page.waitForSelector('.set-row');
say('taps: start a saved workout from the list', `${(await taps()) - t0}`);
const t1 = await taps();
const tt = Date.now();
await page.locator('.set-row .set-v').first().click();
await page.waitForFunction(() => document.querySelector('.set-row.done, .set-row [aria-pressed="true"], .set-v.done') || true);
say('taps: log one prefilled set', `${(await taps()) - t1}`);
await page.waitForTimeout(300);
say('  how long the screen took to answer the tap', await slowTaps());
const setStalls = await stalls();
say('  stalls over 50 ms around logging a set', `${setStalls.length}, longest ${Math.max(0, ...setStalls.map((s) => s[1]))} ms`);

// ---- 3. finish the workout
const t2 = await taps();
const tf = Date.now();
await page.click('.live-head .btn');
await page.waitForSelector('.sheet .btn-primary');
await page.click('.sheet .btn-primary');
await page.waitForSelector('main .stats-grid');
say('taps: finish (button + confirm)', `${(await taps()) - t2}`);
await page.waitForTimeout(300);
say('  how long the screen took to answer the taps', await slowTaps());
if (await page.waitForSelector('.rankup', { timeout: 2500 }).then(() => true, () => false)) { await page.click('.rankup button'); say('  a rank-up card also needed a tap', 'yes'); }
const finStalls = await stalls();
say('  stalls over 50 ms around finishing', `${finStalls.length}, longest ${Math.max(0, ...finStalls.map((s) => s[1]))} ms: ${finStalls.map((s) => s[1]).join(', ')}`);

// ---- 3b. the exercise picker (300+ exercises): open, type, pick
await page.goto(`${base}#/workout`);
await page.waitForSelector('.choose-other');
await slowTaps();
const t3 = await taps();
await page.click('.choose-other'); await page.waitForSelector('.sheet .row');
await page.locator('.sheet .row', { hasText: /Empty workout/ }).click();
await page.waitForSelector('.sheet .pick-row');
await page.fill('.picker .search-input', 'bench'); await page.waitForTimeout(500);
await page.locator('.picker .pick-row').first().click(); await page.click('.pick-footer .btn');
await page.waitForSelector('.set-row');
say('taps: empty workout + one exercise added', `${(await taps()) - t3}`);
await page.waitForTimeout(300);
say('  how long the screen took to answer the taps', await slowTaps());
await page.evaluate(async () => { const { dbDelete } = await import('./src/ui/db.js'); await dbDelete('draft', 'current'); localStorage.removeItem('dg.draft'); });

// ---- 4. open the big screens with 120 workouts of history
await slow(true);
for (const hash of ['ranks', 'progress', 'calendar', 'history', 'recap', 'exercises', 'workouts', 'profile', 'crew']) {
  const t = Date.now();
  await page.goto(`${base}#/${hash}`);
  await page.waitForSelector('main > *');
  await page.waitForTimeout(250);
  const s = await stalls();
  say(`screen #/${hash}`, `${Date.now() - t - 250} ms to draw, stalls ${s.length} (longest ${Math.max(0, ...s.map((x) => x[1]))} ms)`);
}
say('console errors', errors.length ? errors.slice(0, 5).join(' | ') : 'none');
await browser.close(); server.close();
