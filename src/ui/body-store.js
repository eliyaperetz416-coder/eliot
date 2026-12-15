// Progress photos and measurements: storage on THIS phone only (IndexedDB `kv`: key `body` and `bodyphoto:<id>`). They are not part of
// the backup file or the account copy, and "reset" / "delete account" clear the whole `kv` store, so they go with everything else.
import { dbGet, dbPut, dbDelete } from './db.js';
import { cleanBody, addEntry, removeEntry, droppedIds, newId, EMPTY_BODY } from '../core/body.mjs';

const KEY = 'body';
const photoKey = (id) => `bodyphoto:${id}`;
const MAX_SIDE = 1080;

export async function loadBody() {
  try { return cleanBody(await dbGet('kv', KEY)); } catch { return EMPTY_BODY; }
}
const saveBody = (b) => dbPut('kv', b, KEY);
export async function loadPhoto(id) { try { const b = await dbGet('kv', photoKey(id)); return b instanceof Blob ? b : null; } catch { return null; } }

/** A phone photo is large; keep it small and private-sized: at most 1080 px on the long side, JPEG. */
export async function shrinkPhoto(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
  if (!blob) throw new Error('photo');
  return blob;
}

/** Adds one entry: { dateKey, m, file? }. Returns the new body, or null when there was nothing valid to keep. */
export async function addBodyEntry({ dateKey, m, file }) {
  const before = await loadBody();
  const id = newId();
  const photo = !!file;
  const next = addEntry(before, { id, dateKey, photo, m });
  if (next === before) return null;
  if (file) await dbPut('kv', await shrinkPhoto(file), photoKey(id));
  await saveBody(next);
  for (const old of droppedIds({ entries: [...before.entries, ...next.entries.filter((e) => e.id === id)] }, next)) await dbDelete('kv', photoKey(old)).catch(() => {});
  return next;
}

export async function removeBodyEntry(id) {
  const b = removeEntry(await loadBody(), id);
  await saveBody(b);
  await dbDelete('kv', photoKey(id)).catch(() => {});
  return b;
}
