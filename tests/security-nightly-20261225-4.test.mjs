// Security nightly 2026-12-25 (j): after A signs out, B (who switched the language first) must never get A's data or crew token.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { otherAccount, snapshotHash } from '../src/core/sync.mjs';

const A = { profile: { name: 'Alice' }, workouts: [{ id: 'w1' }], crew: { token: 'a' }, settings: { lang: 'en' } };
const lastHash = snapshotHash(A);
const toggled = { ...A, settings: { lang: 'he' } };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('clean sign-out: another account wipes even after a language change', () => {
  assert.equal(otherAccount({ cleanOut: true, lastHash, data: toggled }), 'wipe');
});
test('no sign-out (expired session): unchanged data is wiped, unsaved changes block', () => {
  assert.equal(otherAccount({ lastHash, data: A }), 'wipe');
  assert.equal(otherAccount({ lastHash, data: toggled }), 'block');
  assert.equal(otherAccount({ lastHash, data: A, draft: { id: 'd' } }), 'block');
  assert.equal(otherAccount({ lastHash: null, data: A }), 'block');
  assert.equal(otherAccount({ lastHash: null, data: { profile: null, workouts: [], crew: { token: 'a' } } }), 'block');
  assert.equal(otherAccount({ lastHash: null, data: { profile: null, workouts: [] } }), 'wipe');
});
test('the owner is checked before the data or the crew token is read', () => {
  const src = read('src/main.js');
  const claim = src.indexOf('await claimPhone(session)');
  assert.ok(claim > 0 && claim < src.indexOf('await initStore()') && claim < src.indexOf('await initCrew()'));
});
test('sign-out marks itself clean only after the sync, and signing back in clears the mark', () => {
  const s = read('src/ui/settings.js');
  const sync = s.indexOf("(await syncNow()) !== 'ok'"), mark = s.indexOf('await markCleanSignOut()');
  assert.ok(sync > 0 && mark > sync && s.indexOf('await signOut()', mark) > mark);
  assert.match(read('src/ui/sync.js'), /patchMeta\(\{ userId: s\.user\.id, cleanOut: false \}\)/);
});
test('the blocking screen has its texts in he, he-f and en', () => {
  const [he, en, hef] = ['he', 'en', 'he-f'].map((l) => JSON.parse(read(`src/data/i18n/${l}.json`)));
  for (const k of Object.keys(en).filter((x) => x.startsWith('otheracct.'))) assert.ok(he[k], k);
  assert.equal(Object.keys(en).filter((x) => x.startsWith('otheracct.')).length, 6);
  assert.ok(hef['otheracct.body']);
});

test('an open workout is never clean: sign-out does not mark it and another account is blocked', () => {
  assert.equal(otherAccount({ cleanOut: true, lastHash, data: A, draft: { id: 'd' } }), 'block');
  assert.match(read('src/ui/settings.js'), /if \(session && !store\.draft\) await markCleanSignOut\(\)/);
  assert.match(read('src/ui/sync.js'), /localStorage\.getItem\('dg\.draft'\)/);
});
test('takeover: only the language is left, and nothing from memory can be written back', async () => {
  // a minimal IndexedDB, enough for src/ui/db.js
  const stores = {};
  const later = (fn) => setTimeout(fn, 0);
  const os = (n) => { const m = (stores[n] ??= new Map()); return {
    put: (v, k) => m.set(k ?? v.id ?? v.dateKeyTime, v), delete: (k) => m.delete(k), clear: () => m.clear(),
    get: (k) => { const r = {}; later(() => { r.result = m.get(k); r.onsuccess(); }); return r; },
  }; };
  const db = { transaction: () => { const tx = { objectStore: os }; later(() => later(() => tx.oncomplete?.())); return tx; } };
  globalThis.indexedDB = { open: () => { const r = {}; later(() => { r.result = db; r.onsuccess(); }); return r; } };
  const ls = { 'dg.settings': '{}', 'dg.draft': '{}', 'dg.wodRun': '{}' };
  globalThis.localStorage = new Proxy(ls, { get: (o, k) => ({ getItem: (x) => o[x] ?? null, setItem: (x, v) => { o[x] = v; }, removeItem: (x) => { delete o[x]; } })[k] });
  globalThis.addEventListener ??= () => {};

  const { dbPut, dbBatch, dbDelete, dbGet } = await import('../src/ui/db.js');
  const { updateSettings, getSettings, saveSettings } = await import('../src/ui/storage.js');
  const { DEFAULT_SETTINGS } = await import('../src/core/settings.mjs');
  await updateSettings({ lang: 'en', theme: 'marble', weeklyGoal: 6, morningTime: '05:45', morningCustom: { mon: 'Alice' }, pauses: [{ from: '2026-10-01', to: '2026-10-10' }] });
  await dbPut('kv', { token: 'a' }, 'crew');
  const { resetAll } = await import('../src/ui/backup.js');
  await resetAll({ lang: 'he', kv: { session: { user: { id: 'b' } } } });
  const fresh = { ...DEFAULT_SETTINGS, lang: 'he' };
  assert.deepEqual(getSettings(), fresh);
  assert.deepEqual(JSON.parse(ls['dg.settings']), fresh);
  assert.deepEqual(Object.keys(ls).sort(), ['dg.settings', 'dg.wiped']);
  // late writers of the old app: draft flush, quests, crew, settings
  await dbPut('draft', { id: 'alice' }, 'current');
  await dbPut('kv', { token: 'a' }, 'crew');
  await dbBatch([['put', 'game', { x: 1 }, 'me']]);
  await dbDelete('kv', 'session');
  await saveSettings({ morningCustom: 'late' });
  assert.equal(await dbGet('draft', 'current'), undefined);
  assert.equal(await dbGet('kv', 'crew'), undefined);
  assert.equal(await dbGet('game', 'me'), undefined);
  assert.deepEqual(await dbGet('kv', 'dg.settings'), fresh);
  assert.equal((await dbGet('kv', 'session')).user.id, 'b');
});
