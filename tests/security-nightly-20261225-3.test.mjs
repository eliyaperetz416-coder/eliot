// Security nightly 2026-12-25 (D): after a pull, an offline start left the "synced" hash pending; a workout logged then counted as
// already synced, was never uploaded and was deleted by the next pull. Runs the real src/ui/sync.js with in-memory fakes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const stubs = {
  'auth.js': 'export const getSession = async () => ({ user: { id: "u1" } }); export const onAuth = () => () => {}; export const authFetch = async (path, init = {}) => globalThis.__f.fetch(path, init);',
  'backup.js': 'export const collectData = async () => structuredClone(globalThis.__f.local); export const applyImport = async (b) => { globalThis.__f.local = structuredClone(b.data); }; export const resetAll = async () => {};',
  'store.js': 'export const store = { draft: null }; export const subscribe = () => () => {}; export const repairLocalWorkouts = async () => false;',
  'storage.js': 'export const onSettings = () => () => {}; export const getSettings = () => ({}); export const saveSettings = async () => {};',
  'db.js': 'export const writeMark = () => 0; export const dbGet = async (s, k) => globalThis.__f.kv[k] ?? null; export const dbPut = async (s, v, k) => { globalThis.__f.kv[k] = v; };',
};
const hook = `const stubs = ${JSON.stringify(stubs)};
export async function resolve(spec, ctx, next) {
  const m = /^\\.\\/(auth|backup|store|storage|db)\\.js$/.exec(spec);
  if (m && ctx.parentURL?.endsWith('/src/ui/sync.js')) return { url: 'stub:' + m[1] + '.js', shortCircuit: true };
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  if (url.startsWith('stub:')) return { format: 'module', source: stubs[url.slice(5)], shortCircuit: true };
  return next(url, ctx);
}`;
register('data:text/javascript,' + encodeURIComponent(hook));

const wk = (id) => ({ id, startedMs: 1000, dateKey: '2026-12-20', entries: [] });
const data = (...ids) => ({ workouts: ids.map(wk), deleted: { workouts: [] } });
const ids = (d) => d.workouts.map((w) => w.id).sort();

const net = { onLine: true };
let reloads = 0;
Object.defineProperty(globalThis, 'navigator', { value: net, configurable: true });
globalThis.location = { reload() { reloads++; } };
const { syncNow } = await import('../src/ui/sync.js');
const { packData, unpackData } = await import('../src/core/sync.mjs');

async function setup(local, remote, meta) {
  const f = { local, kv: { sync: meta }, row: { version: remote.version, data: await packData(remote.data) }, writes: 0 };
  f.fetch = async (path, init) => {
    const ok = (body) => ({ ok: true, status: 200, json: async () => body });
    if (init.method) { f.writes++; f.row = { version: f.row.version + 1, data: JSON.parse(init.body).data }; return ok([{ version: f.row.version }]); }
    return ok([path.includes('app_version') ? { version: f.row.version, app_version: null } : f.row]);
  };
  f.account = async () => ids(await unpackData(f.row.data));
  f.otherPhone = async (d) => { f.row = { version: f.row.version + 1, data: await packData(d) }; };
  net.onLine = true; reloads = 0;
  return (globalThis.__f = f);
}

test('pull, offline start, a workout logged, back online: it is uploaded and survives the next pull', async () => {
  const f = await setup(data(), { version: 2, data: data('old') }, { userId: 'u1', syncedVersion: null, lastHash: null });
  assert.equal(await syncNow(), 'ok');
  assert.deepEqual(ids(f.local), ['old']);
  net.onLine = false; // the start after the reload has no network
  assert.equal(await syncNow(), 'offline');
  f.local.workouts.push(wk('gym-offline'));
  net.onLine = true;
  assert.equal(await syncNow(), 'ok');
  assert.deepEqual(await f.account(), ['gym-offline', 'old']);
  await f.otherPhone(data('old', 'gym-offline', 'phone-B'));
  assert.equal(await syncNow(), 'ok');
  assert.deepEqual(ids(f.local), ['gym-offline', 'old', 'phone-B']);
});

test('after a pull or a merge nothing is pushed or applied again (no ping-pong)', async () => {
  for (const local of [data(), data('mine')]) {
    const f = await setup(local, { version: 2, data: data('old') }, { userId: 'u1', syncedVersion: null, lastHash: null });
    await syncNow();
    const writes = f.writes, r = reloads;
    await syncNow(); await syncNow();
    assert.equal(f.writes, writes);
    assert.equal(reloads, r);
  }
});

for (const [name, otherSaved] of [['same server version: push', false], ['another phone saved: merge', true]]) {
  test(`a phone already holding needsRehash loses nothing (${name})`, async () => {
    const f = await setup(data('old', 'gym-offline'), { version: 3, data: data('old') }, { userId: 'u1', syncedVersion: 3, lastHash: 'before', needsRehash: true });
    if (otherSaved) await f.otherPhone(data('old', 'phone-B'));
    const all = ['gym-offline', 'old', ...(otherSaved ? ['phone-B'] : [])];
    assert.equal(await syncNow(), 'ok');
    assert.deepEqual(await f.account(), all);
    assert.deepEqual(ids(f.local), all);
    assert.equal(await syncNow(), 'ok');
    assert.equal(f.writes, 1, 'uploaded once');
  });
}
