// Security nightly 2026-12-20: merging two VALID copies can pass the caps; the merged copy must never be written or applied
// (every other phone would refuse it as "rejected" for ever). Runs the real src/ui/sync.js with an in-memory fake of the server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { mergeData, validData } from '../src/core/backup.mjs';

const stubs = {
  'auth.js': 'export const getSession = async () => globalThis.__f.session; export const onAuth = () => () => {}; export const authFetch = async (path, init = {}) => globalThis.__f.fetch(path, init);',
  'backup.js': 'export const collectData = async () => globalThis.__f.local; export const applyImport = async (b) => { globalThis.__f.applied.push(b); return {}; }; export const resetAll = async () => {};',
  'store.js': 'export const store = { draft: null }; export const subscribe = () => () => {}; export const repairLocalWorkouts = async () => false;',
  'storage.js': 'export const onSettings = () => () => {}; export const getSettings = () => ({}); export const saveSettings = async () => {};',
  'db.js': 'export const writeMark = () => 0; export const dbGet = async (s, k) => globalThis.__f.kv[k] ?? null; export const dbPut = async (s, v, k) => { globalThis.__f.kv[k] = v; };',
};
const hook = `export async function resolve(spec, ctx, next) {
  const m = /^\\.\\/(auth|backup|store|storage|db)\\.js$/.exec(spec);
  if (m && ctx.parentURL?.endsWith('/src/ui/sync.js')) return { url: 'stub:' + m[1] + '.js', shortCircuit: true };
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  if (url.startsWith('stub:')) return { format: 'module', source: ${JSON.stringify(JSON.stringify(stubs))}[0] ? JSON.parse(${JSON.stringify(JSON.stringify(stubs))})[url.slice(5)] : '', shortCircuit: true };
  return next(url, ctx, next);
}`;
register('data:text/javascript,' + encodeURIComponent(hook));

const mk = (pre, n, sets = 0) => ({ workouts: Array.from({ length: n }, (_, i) => ({ id: `${pre}${i}`, startedMs: 1000 + i, dateKey: '2026-01-01',
  entries: sets ? [{ exerciseId: 'bench', sets: Array.from({ length: sets }, () => ({ kg: 50, reps: 5 })) }] : [] })), deleted: { workouts: [] } });

async function run(local, remoteData) {
  const { packData } = await import('../src/core/sync.mjs');
  const writes = [];
  const remoteRow = { version: 5, data: await packData(remoteData), app_version: '1.0.0' };
  globalThis.__f = {
    session: { user: { id: 'u1' } }, local, applied: [], writes,
    kv: { sync: { userId: 'u1', syncedVersion: 3, lastHash: 'old', needsRehash: false } },
    fetch: async (path, init) => {
      const ok = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
      if (init.method === 'POST' || init.method === 'PATCH') { writes.push(init.body); return ok([{ version: 6 }]); }
      if (path.includes('select=version,app_version')) return ok([{ version: 5, app_version: '1.0.0' }]);
      return ok([remoteRow]);
    },
  };
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true }); globalThis.location = { reload() {} };
  const { syncNow } = await import('../src/ui/sync.js');
  return { status: await syncNow(), f: globalThis.__f };
}

test('6,000 + 6,000 workouts: the merged copy (over the cap) is not written, local data is kept, status is too-big', async () => {
  const A = mk('a', 6000), B = mk('b', 6000);
  assert.ok(validData(A) && validData(B) && !validData(mergeData(A, B)));
  const { status, f } = await run(A, B);
  assert.equal(status, 'too-big');
  assert.equal(f.writes.length, 0, 'nothing was written to the server');
  assert.equal(f.applied.length, 0, 'the phone kept its own data');
});

test('250 workouts x 150 sets on each side: same result', async () => {
  const A = mk('a', 250, 150), B = mk('b', 250, 150);
  const { status, f } = await run(A, B);
  assert.equal(status, validData(mergeData(A, B)) ? 'ok' : 'too-big');
  if (status === 'too-big') assert.equal(f.writes.length, 0);
});

test('a normal merge still writes and applies', async () => {
  const { status, f } = await run(mk('a', 3), mk('b', 3));
  assert.equal(status, 'ok');
  assert.equal(f.writes.length, 1);
});

// ---- round 2 ----
import { overCaps, cleanRenames, cleanBases } from '../src/core/backup.mjs';
import { buildWorkouts, MAX_TOTAL_ENTRIES } from '../src/core/import-history.mjs';
import { updateEntry, cleanRoutineNote, MAX_NOTE } from '../src/core/routines.mjs';
import { readFileSync } from 'node:fs';

test('a copy that is invalid for a non-size reason gets its own status, and is not written', async () => {
  const bad = { ...mk('a', 3), folders: [{ id: 'f1' }] }; // folder without a text name
  assert.ok(!validData(bad) && !overCaps(bad));
  const { status, f } = await run(bad, mk('b', 2));
  assert.equal(status, 'invalid-local');
  assert.equal(f.writes.length, 0);
  assert.equal(f.applied.length, 0);
});

test('count overflow is still "too-big" (overCaps)', () => {
  assert.ok(overCaps(mergeData(mk('a', 6000), mk('b', 6000))));
  assert.ok(!overCaps(mk('a', 3)));
});

test('invalid-local has he + en text, next to too-big', () => {
  for (const l of ['en', 'he']) {
    const j = JSON.parse(readFileSync(new URL(`../src/data/i18n/${l}.json`, import.meta.url)));
    assert.ok(j['sync.state.invalid-local'] && j['sync.state.invalid-local'] !== j['sync.state.too-big']);
  }
});

test('saved-workout notes are cut to 2000 characters', () => {
  assert.equal(cleanRoutineNote('x'.repeat(5000)).length, MAX_NOTE);
  const r = { entries: [{ id: 'e1', sets: 3, repsMin: 8, repsMax: 10, restSec: 90 }] };
  updateEntry(r, 'e1', { notes: 'y'.repeat(9000) });
  assert.equal(r.entries[0].notes.length, 2000);
  assert.match(readFileSync(new URL('../src/ui/routines.js', import.meta.url), 'utf8'), /maxlength: 2000/);
});

test('CSV import never exceeds the entries cap (newest kept)', () => {
  const byId = { bench: { id: 'bench', type: 'weight' }, row: { id: 'row', type: 'weight' } };
  const matches = new Map([['Bench', { id: 'bench' }], ['Row', { id: 'row' }]]);
  const groups = Array.from({ length: 10 }, (_, i) => ({ key: `g${i}`, name: 'w', startMs: 1e12 + i * 1e8, endMs: 1e12 + i * 1e8 + 1e6,
    sets: ['Bench', 'Row', 'Bench', 'Row'].map((exercise) => ({ exercise, weight: 50, reps: 5 })) })); // 4 entries each
  const r = buildWorkouts(groups, matches, byId, { maxEntries: 17 });
  assert.equal(r.workouts.length, 4);
  assert.ok(r.workouts.reduce((n, w) => n + w.entries.length, 0) <= 17);
  assert.equal(r.workouts.at(-1).startedMs, groups.at(-1).startMs, 'the newest is kept');
  assert.equal(r.cut, 6);
  assert.ok(MAX_TOTAL_ENTRIES === 50000);
  assert.equal(buildWorkouts(groups, matches, byId, {}).workouts.length, 10);
});

test('renames and bases cleaners drop bad values', () => {
  assert.deepEqual(cleanRenames({ a: { he: ' שם ', en: 5 }, b: 'x', c: {}, __proto__: null, d: { en: 'z'.repeat(99) } }), { a: { he: 'שם' }, d: { en: 'z'.repeat(60) } });
  assert.deepEqual(cleanRenames('x'), {});
  assert.deepEqual(cleanBases({ a: 20, b: '20', c: 1000, d: 999, e: -1, f: NaN, g: null }), { a: 20, d: 999 });
  assert.ok(validData({ ...mk('a', 1), renames: cleanRenames({ a: 1 }), bases: cleanBases({ a: 1e9 }) }));
});

test('initStore and collectData use the cleaners and persist the heals (source check)', () => {
  const st = readFileSync(new URL('../src/ui/store.js', import.meta.url), 'utf8');
  assert.match(st, /cleanRenames\(rawRenames\)/); assert.match(st, /cleanBases\(rawBases\)/);
  assert.match(st, /dbPut\('profile', profile, 'me'\)/); assert.match(st, /dbPut\('folders', f\)/); assert.match(st, /dbDelete\('custom'/);
  const bk = readFileSync(new URL('../src/ui/backup.js', import.meta.url), 'utf8');
  assert.match(bk, /renames: cleanRenames\(renames\)/); assert.match(bk, /bases: cleanBases\(bases\)/);
});
