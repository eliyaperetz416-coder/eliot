// Security nightly 2026-12-20: merging two VALID copies can pass the caps; the merged copy must never be written or applied
// (every other phone would refuse it as "rejected" for ever). Runs the real src/ui/sync.js with an in-memory fake of the server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { mergeData, validData } from '../src/core/backup.mjs';

const stubs = {
  'auth.js': 'export const getSession = async () => globalThis.__f.session; export const onAuth = () => () => {}; export const authFetch = async (path, init = {}) => globalThis.__f.fetch(path, init);',
  'backup.js': 'export const collectData = async () => globalThis.__f.local; export const applyImport = async (b) => { globalThis.__f.applied.push(b); return {}; }; export const resetAll = async () => {};',
  'store.js': 'export const store = { draft: null }; export const subscribe = () => () => {};',
  'storage.js': 'export const onSettings = () => () => {};',
  'db.js': 'export const dbGet = async (s, k) => globalThis.__f.kv[k] ?? null; export const dbPut = async (s, v, k) => { globalThis.__f.kv[k] = v; };',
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
