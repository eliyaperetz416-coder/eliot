// Runs the account sync (OUR DESIGN, spec 4.3, hardened after the branch review). Decisions live in core/sync.mjs.
// kv 'sync' = { userId, syncedVersion, lastHash, needsRehash (only left by older versions), consentAt, consentVersion, consentSent }
//  * every write is "only if the server still has version N" (compare-and-swap); a lost race reruns and merges
//  * "dirty" = the snapshot hashes differently from the one last synced (key order does not matter)
//  * a pull or merge is applied only if nothing changed on this phone since the decision, and never during a workout
import { getSession, authFetch, onAuth } from './auth.js';
import { collectData, applyImport, resetAll } from './backup.js';
import { store, subscribe, repairLocalWorkouts } from './store.js';
import { onSettings } from './storage.js';
import { dbGet, dbPut } from './db.js';
import { decideSync, byteLength, MAX_SYNC_BYTES, hasLocalData, snapshotHash, newerApp, packData, unpackData, unreadableCopy, SYNC_DEBOUNCE_MS } from '../core/sync.mjs';
import { mergeData, validData, overCaps } from '../core/backup.mjs';
import { stripCoercers } from '../core/draft.mjs';
import { APP_VERSION } from '../version.js';

/** status: 'idle' | 'syncing' | 'ok' | 'offline' | 'signed-out' | 'waiting' | 'too-big' | 'invalid-local' | 'rejected' | 'other-user' | 'old-app' | 'switched' */
// bytes: size of the account copy as last sent or read (Settings shows how much of the room is used, OUR DESIGN 2026-12-13)
export const syncState = { status: 'idle', lastOkAt: null, bytes: null };
const listeners = new Set();
export const onSync = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const set = (status) => { syncState.status = status; if (status === 'ok') syncState.lastOkAt = Date.now(); listeners.forEach((fn) => fn(syncState)); return status; };

const META = 'sync';
const getMeta = async () => ({ userId: null, syncedVersion: null, lastHash: null, needsRehash: false, ...((await dbGet('kv', META).catch(() => null)) ?? {}) });
const patchMeta = async (patch) => { const m = { ...(await getMeta()), ...patch }; await dbPut('kv', m, META); return m; };

/** Saved by the sign-in screen; sent with the first upload of this account. */
export const recordConsent = (version, now = Date.now()) => patchMeta({ consentAt: now, consentVersion: version, consentSent: false });
/** True once this phone has synced with the account at least once. */
export const syncedOnce = async () => (await getMeta()).syncedVersion != null;

const UPLOAD_MS = 60000;
const json = async (r) => { try { return await r.json(); } catch { return null; } };

async function remoteVersion(uid) {
  const r = await authFetch(`/rest/v1/user_data?select=version,app_version&user_id=eq.${uid}`);
  if (!r.ok) throw new Error(`http_${r.status}`);
  const row = (await json(r))?.[0];
  return { version: row?.version ?? null, appVersion: row?.app_version ?? null };
}
/** -> { data, version } | null (no row) | 'unreadable' (a packed copy this phone cannot open) */
async function remoteFull(uid) {
  const r = await authFetch(`/rest/v1/user_data?select=data,version&user_id=eq.${uid}`, {}, UPLOAD_MS);
  if (!r.ok) throw new Error(`http_${r.status}`);
  const row = (await json(r))?.[0];
  if (!row) return null;
  await noteBytes(byteLength(JSON.stringify(row.data ?? null)));
  try { return { data: stripCoercers(await unpackData(row.data)), version: row.version }; } catch { return 'unreadable'; }
}
const noteBytes = async (bytes) => { syncState.bytes = bytes; await patchMeta({ bytes }); };

/** Writes the snapshot only if the server still holds `expected` (null = no row yet). -> { status: 'ok', version } | 'conflict' | 'too-big' | 'invalid-local' | 'rejected' */
async function write(uid, data, expected, meta) {
  // Security nightly 2026-12-20 (OUR DESIGN): a merge of two valid copies can pass the caps; the server must never hold a copy every other phone refuses
  // (2026-12-20, round 2) a count overflow is "account full"; any other invalid copy gets its own message and is also never sent
  if (!validData(data)) return overCaps(data) ? 'too-big' : 'invalid-local';
  const row = { user_id: uid, data: await packData(data), app_version: APP_VERSION };
  // Security nightly 2026-12-25 (OUR DESIGN): small when packed but too large unpacked is "account full" too, not a server refusal
  if (unreadableCopy(data, row.data)) return 'too-big';
  if (!meta.consentSent && meta.consentAt) { row.consent_at = new Date(meta.consentAt).toISOString(); row.consent_version = meta.consentVersion; }
  const body = JSON.stringify(row);
  const size = byteLength(body);
  if (size > MAX_SYNC_BYTES) { await noteBytes(size); return 'too-big'; }
  const headers = { Prefer: 'return=representation' };
  const r = expected == null
    ? await authFetch('/rest/v1/user_data?select=version', { method: 'POST', headers, body }, UPLOAD_MS)
    : await authFetch(`/rest/v1/user_data?user_id=eq.${uid}&version=eq.${expected}&select=version`, { method: 'PATCH', headers, body }, UPLOAD_MS);
  if (r.status === 409) return 'conflict';
  if (r.status >= 400 && r.status < 500) return r.status === 401 ? 'offline' : 'rejected';
  if (!r.ok) throw new Error(`http_${r.status}`);
  const back = (await json(r))?.[0];
  if (!back) return 'conflict'; // the PATCH matched no row: another phone wrote first
  if (row.consent_at) await patchMeta({ consentSent: true });
  await noteBytes(size);
  return { status: 'ok', version: back.version };
}

let applying = false;
let refusedVersion = null; // the server version of a copy this phone refused (see once)
/** Replaces this phone's data with `data` unless something changed since the decision; then reloads. -> 'applied' | 'changed' */
async function applyLocal(data, version, hashAtDecision) {
  if (store.draft || snapshotHash(await collectData()) !== hashAtDecision) return 'changed';
  applying = true;
  await applyImport({ data }, 'replace');
  // Security nightly 2026-12-25 (OUR DESIGN): the hash of what is really on the phone is saved now, not at the next start. An offline start
  // left it pending, a workout logged then was counted as already synced, never uploaded, and deleted by the next pull.
  // What the next start repairs makes the phone "dirty" and is uploaded once. A hash that cannot be read is left empty (= dirty).
  let lastHash = null;
  try { lastHash = snapshotHash(await collectData()); } catch { /* keep null */ }
  await patchMeta({ syncedVersion: version, lastHash, needsRehash: false });
  location.reload();
  return 'applied';
}

/** 2026-12-21 (OUR DESIGN): the first time a copy is refused as invalid, cut oversized local workouts back to the caps and retry; later times it just reports. */
let repaired = false;
async function repairOnce() { if (repaired) return false; repaired = true; return repairLocalWorkouts(); }

/** One round. -> a status, or 'again' when it lost a race and must run once more. */
async function once(fromChange) {
  const s = await getSession();
  if (!s) return 'signed-out';
  if (navigator.onLine === false) return 'offline';
  const uid = s.user.id;
  let meta = await getMeta();
  let local = await collectData();
  let hash = snapshotHash(local);
  if (meta.userId && meta.userId !== uid) { // another account signed in on this phone
    if (meta.lastHash !== hash) return 'other-user'; // the previous account has unsaved changes here: never mix them in
    await resetAll(); // everything here is already in the previous account
    await dbPut('kv', s, 'session');
    await patchMeta({ userId: uid, syncedVersion: null, lastHash: null, needsRehash: false, consentSent: false, consentAt: meta.consentAt ?? null, consentVersion: meta.consentVersion ?? null });
    // OUR DESIGN (security 2026-12-09): the screens still hold the previous account's data in memory; start fresh like every other wipe
    location.reload();
    return 'switched';
  }
  if (!meta.userId) meta = await patchMeta({ userId: uid });
  // 2026-12-25 (OUR DESIGN): a flag left by an older version may hide unsynced changes, so the phone counts as dirty (push, or merge: nothing is lost)
  if (meta.needsRehash) meta = await patchMeta({ lastHash: null, needsRehash: false });
  const localDirty = hash !== meta.lastHash;
  if (fromChange && !localDirty) return 'ok'; // a change that left the data as it was (opening a screen, a recompute)
  const { version: rv, appVersion } = await remoteVersion(uid);
  // a newer app wrote last: this older copy must not write over it (it may drop what it does not know). Its own changes wait here.
  if (newerApp(appVersion, APP_VERSION)) return 'old-app';
  const action = decideSync({ remoteVersion: rv, syncedVersion: meta.syncedVersion, localDirty, localHasData: hasLocalData(local) });
  if (action === 'none') return 'ok';
  if (action !== 'push' && rv != null && rv === refusedVersion) return 'rejected'; // 2026-12-23: this exact copy was already refused; no new download or retry until it changes
  if (action === 'push') {
    const w = await write(uid, local, rv, meta);
    if (w === 'conflict' || (w === 'invalid-local' && await repairOnce())) return 'again';
    if (typeof w === 'string') return w;
    await patchMeta({ syncedVersion: w.version, lastHash: hash });
    return 'ok';
  }
  if (store.draft) return 'waiting'; // pull and merge replace the phone's data: never during a workout
  const remote = await remoteFull(uid);
  if (!remote) return 'again';
  if (remote === 'unreadable') { refusedVersion = rv ?? null; return 'rejected'; } // never replace the phone's data with a copy it cannot open
  if (!validData(remote.data)) { refusedVersion = rv ?? null; return 'rejected'; } // never replace the phone's data with something that is not ours
  // Security nightly 2026-12-23 (OUR DESIGN): a copy that passes every check but cannot be stored (IndexedDB throws) is a refused copy, not "offline"; it is remembered so the phone does not retry it for ever
  const apply = async (data, version) => {
    try { return await applyLocal(data, version, hash); } catch { applying = false; refusedVersion = rv ?? null; return 'rejected'; }
  };
  if (action === 'pull') { const a = await apply(remote.data, remote.version); return a === 'changed' ? 'again' : a === 'rejected' ? a : 'ok'; }
  const merged = mergeData(local, remote.data);
  const w = await write(uid, merged, remote.version, meta);
  if (w === 'conflict' || (w === 'invalid-local' && await repairOnce())) return 'again';
  if (typeof w === 'string') return w;
  const a = await apply(merged, w.version);
  return a === 'changed' ? 'again' : a === 'rejected' ? a : 'ok';
}

let running = null, rerun = false, timer = null, started = false;
/** One sync (repeated when it lost a race or a change came in meanwhile). Never throws; the result is also in syncState. */
export function syncNow({ fromChange = false } = {}) {
  if (running) { rerun = true; return running; }
  running = (async () => {
    let res = 'ok';
    try {
      set('syncing');
      for (let i = 0; i < 4; i++) {
        rerun = false;
        res = await once(fromChange && i === 0);
        if (res !== 'again' && !rerun) break;
        fromChange = false;
      }
      if (res === 'again') res = 'offline';
    } catch { res = 'offline'; } finally { running = null; }
    return set(res);
  })();
  return running;
}

const onChange = () => {
  if (applying) return;
  clearTimeout(timer);
  timer = setTimeout(() => { syncNow({ fromChange: true }); }, SYNC_DEBOUNCE_MS);
};

export function startSync() {
  if (started) return;
  started = true;
  getMeta().then((m) => { if (syncState.bytes == null && Number.isFinite(m.bytes)) { syncState.bytes = m.bytes; listeners.forEach((fn) => fn(syncState)); } }).catch(() => {});
  subscribe(onChange);
  onSettings(onChange);
  addEventListener('online', () => { syncNow(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  onAuth((s) => { if (s) syncNow(); });
  syncNow();
}
