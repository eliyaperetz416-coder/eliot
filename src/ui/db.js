// IndexedDB wrapper. One database, versioned stores. Every call is promise based and may reject (private mode etc.).
import { stripCoercers } from '../core/draft.mjs';
const NAME = 'demigod';
const VERSION = 4;
export const STORES = { kv: undefined, profile: undefined, bodyweight: 'dateKeyTime', workouts: 'id', bests: undefined, draft: undefined, routines: 'id', folders: 'id', plans: 'id', custom: 'id', blobs: undefined, game: undefined };

let dbp = null;
// Security nightly 2026-12-25 (OUR DESIGN): every read is cleaned (stripCoercers), so a value already stored cannot stop the app from opening.
// Security nightly 2026-12-25 (OUR DESIGN): after a wipe the app is still running for a moment with the previous person's data in
// memory (the draft is flushed on page hide, quests are collected, the crew is saved). Every later write is dropped until the reload.
let sealed = false;
// OUR DESIGN (31.12): how many times the person's data was written in this window. The sync replaces the phone's data with a merged copy;
// a change typed while it was preparing that copy would be erased, so it takes a mark first and writes only if nothing moved since.
// The sync's own bookkeeping and the sign-in session (other 'kv' keys) do not count.
let writes = 0;
const DATA_KV = new Set(['renames', 'requests', 'bases', 'notes', 'schedule', 'deleted', 'crew', 'model']);
const touches = (store, key) => store !== 'kv' || DATA_KV.has(key);
export const writeMark = () => writes;
// another open window of the app holds that data too: it stops writing and starts fresh
globalThis.addEventListener?.('storage', (e) => { if (e.key === 'dg.wiped' && e.newValue) { sealed = true; globalThis.location.reload(); } });
/** Empties every store and writes `kv` ({ key: value }) in one transaction, then accepts no more writes. The caller reloads the page. */
export async function dbWipe(kv = {}) {
  const db = await openDb();
  sealed = true;
  return new Promise((res, rej) => {
    const tx = db.transaction(Object.keys(STORES), 'readwrite');
    for (const name of Object.keys(STORES)) tx.objectStore(name).clear();
    for (const [key, value] of Object.entries(kv)) tx.objectStore('kv').put(value, key);
    tx.oncomplete = res;
    tx.onerror = tx.onabort = () => { sealed = false; rej(tx.error); };
  });
}
export function openDb() {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(NAME, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, keyPath ? { keyPath } : undefined);
      }
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('db blocked'));
  });
  return dbp;
}

const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export async function dbGet(store, key) { const db = await openDb(); return stripCoercers(await wrap(db.transaction(store).objectStore(store).get(key))); }
export async function dbAll(store) { const db = await openDb(); return stripCoercers(await wrap(db.transaction(store).objectStore(store).getAll())); }
export async function dbPut(store, value, key) {
  const db = await openDb();
  if (sealed) return;
  if (touches(store, key)) writes++;
  return new Promise((res, rej) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(value, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
export async function dbDelete(store, key) {
  const db = await openDb();
  if (sealed) return;
  if (touches(store, key)) writes++;
  return new Promise((res, rej) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).delete(key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
/** Several writes in one transaction (all or nothing). ops: [['put', store, value, key?] | ['delete', store, key] | ['clear', store]] */
export async function dbBatch(ops, { since = null } = {}) {
  const db = await openDb();
  if (sealed) return;
  // checked and the transaction opened in one go (no await between): a later write runs after this one and is kept
  if (since != null && writes !== since) return false;
  if (ops.some(([kind, store, a, b]) => touches(store, kind === 'put' ? b : a))) writes++;
  const names = [...new Set(ops.map((o) => o[1]))];
  return new Promise((res, rej) => {
    const tx = db.transaction(names, 'readwrite');
    for (const [kind, store, a, b] of ops) {
      const os = tx.objectStore(store);
      if (kind === 'put') os.put(a, b); else if (kind === 'clear') os.clear(); else os.delete(a);
    }
    tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
  });
}
