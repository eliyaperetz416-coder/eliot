// Account sync decisions (OUR DESIGN, spec section 4.3, hardened after the branch review).
// The server counts every write (user_data.version, migration 014). The phone remembers the version it last saw
// (syncedVersion) and the hash of the snapshot it last synced; "dirty" = today's snapshot hashes differently.
// When both sides changed, the two are merged (mergeData), so a stale copy never overwrites newer data.
import { checksum } from './backup.mjs';

export const MAX_SYNC_BYTES = 800_000; // the server allows 1 MB of jsonb text (migration 020), which is wider than compact JSON
export const SYNC_DEBOUNCE_MS = 3000;

/** JSON with object keys sorted at every level, so the same data always gives the same text (jsonb re-sorts keys). */
export function stableStringify(v) {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
export const snapshotHash = (data) => checksum(stableStringify(data));

const ARRAYS = ['workouts', 'routines', 'plans', 'custom', 'folders', 'bodyweight'];
export const hasLocalData = (d) => !!d?.profile || !!d?.game || ARRAYS.some((k) => (d?.[k]?.length ?? 0) > 0);

/** 'none' | 'push' | 'pull' | 'merge' */
export function decideSync({ remoteVersion, syncedVersion, localDirty, localHasData }) {
  if (remoteVersion == null) return localHasData ? 'push' : 'none';
  if (syncedVersion == null) return localHasData ? 'merge' : 'pull';
  if (remoteVersion !== syncedVersion) return localDirty ? 'merge' : 'pull';
  return localDirty ? 'push' : 'none';
}

/** Security nightly 2026-12-25 (OUR DESIGN): a session of another account than the phone's. 'wipe' = nothing of the previous account is lost:
 * it signed out right after a successful sync (later boot or language changes do not count), or the phone still matches that sync, or holds nothing.
 * 'block' = really unsaved changes (an open workout always is one): the app must not open. */
export const otherAccount = ({ cleanOut, lastHash, data, draft }) =>
  (!draft && (cleanOut || lastHash === snapshotHash(data) || !(hasLocalData(data) || data?.crew)) ? 'wipe' : 'block');

export const byteLength = (text) => new TextEncoder().encode(text).length;
export const tooBig = (json) => byteLength(json) > MAX_SYNC_BYTES;

/* ---- packed account copy (OUR DESIGN, 2026-12-13, Elia approved) ----
 * The whole account was one JSON row, and a regular workout takes ~5.8 KB, so the 800 KB limit was reached after ~140 workouts.
 * The copy is now gzip-compressed (about 9x smaller) and sent as base64 text inside the same row: room for ~1,000 workouts.
 * Only what travels to the server is packed; the phone keeps its data as before, so merging, versions and hashes do not change.
 * `workouts: 'packed'` is on purpose: an older app's validData refuses a non-list `workouts`, so it never applies (or wipes
 * the phone with) a copy it cannot read. `bytes` is the unpacked size, for the server's "data shrank" alarm (migration 034). */
export const PACK_FORMAT = 'gzip-b64-1';
export const WARN_AT = 0.7; // OUR DESIGN: Settings warns when the account copy uses 70% of its room
export const isPacked = (d) => !!d && typeof d === 'object' && d.packed === PACK_FORMAT && typeof d.z === 'string';

const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
// Security nightly 2026-12-15 (OUR DESIGN): a packed copy that claims a small size but unpacks to gigabytes froze a new phone at sign-in
// (gzip inflates ~1000x). Unpacking stops as soon as the output passes what the copy claims (+10%), and never goes above 16 MB (2026-12-18:
// a 50 KB copy claiming 36 MB unpacked to 13M tiny arrays and ran the phone out of memory). The real limit is the 800 KB PACKED row (an account of
// 1500 workouts is 3.7 MB unpacked), so 16 MB is only a ceiling; MAX_UNPACKED_VALUES below is what stops tiny-array bombs.
export const MAX_UNPACKED_BYTES = 16_000_000;
// OUR DESIGN: the unpacked text may hold at most 200,000 '[' and '{' characters (1500 workouts x 6 exercises x 4 sets has 58,500; the bomb has ~13,000,000).
export const MAX_UNPACKED_VALUES = 200_000;
/** Security nightly 2026-12-23 (OUR DESIGN): 20,000 levels of nested JSON in a few hundred packed bytes made IndexedDB throw RangeError for ever (sync "offline", a new phone never opened).
 * Real data is about 8 levels deep; the unpacked text may nest at most MAX_UNPACKED_DEPTH levels ('[' / '{' outside strings). */
export const MAX_UNPACKED_DEPTH = 32;
export function tooManyValues(text, max = MAX_UNPACKED_VALUES) {
  let n = 0, depth = 0, inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (inStr) { if (c === 92) i++; else if (c === 34) inStr = false; continue; }
    if (c === 34) inStr = true;
    else if (c === 91 || c === 123) { if (++n > max || ++depth > MAX_UNPACKED_DEPTH) return true; }
    else if (c === 93 || c === 125) depth--;
  }
  return false;
}
// OUR DESIGN (security nightly 2026-12-25): the other limits of a packed copy, checked before it is sent or grown by an import.
// The server (migration 043) refuses a claimed size above MAX_UNPACKED_BYTES or above 60 times the packed text; the reader also refuses too many values.
export const MAX_PACK_RATIO = 60;
/** True when `packed` (= packData(data)) is a copy the server or another phone would refuse. `share` < 1 asks for that much headroom. */
export function unreadableCopy(data, packed, share = 1) {
  if (!isPacked(packed)) return false;
  return packed.bytes > MAX_UNPACKED_BYTES * share || packed.bytes > MAX_PACK_RATIO * share * packed.z.length
    || tooManyValues(JSON.stringify(data), MAX_UNPACKED_VALUES * share);
}
async function pipeLimited(bytes, stream, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = []; let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) { try { await reader.cancel(); } catch { /* already closing */ } throw new Error('too_big_unpacked'); }
    parts.push(value);
  }
  const out = new Uint8Array(total); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
export const canPack = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(text) {
  const raw = atob(text);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** The account copy as it is sent: packed when this phone can compress, else the data itself (as before). */
export async function packData(data) {
  if (!canPack()) return data;
  const raw = new TextEncoder().encode(JSON.stringify(data));
  return { packed: PACK_FORMAT, workouts: 'packed', bytes: raw.length, z: toBase64(await pipe(raw, new CompressionStream('gzip'))) };
}

/** The data inside a copy from the server. A plain (older) copy comes back as it is. Throws when a packed copy cannot be read. */
export async function unpackData(d) {
  if (!isPacked(d)) {
    if (d && typeof d === 'object' && 'packed' in d) throw new Error('unknown_pack'); // a format from a newer app
    return d;
  }
  if (!canPack()) throw new Error('no_gzip');
  const claimed = Number.isFinite(d.bytes) && d.bytes > 0 ? d.bytes : 0;
  if (claimed > MAX_UNPACKED_BYTES) throw new Error('too_big_unpacked'); // a claim above the limit is not a real account: unreadable, no work done
  const limit = Math.min(MAX_UNPACKED_BYTES, Math.max(1_000_000, Math.ceil(claimed * 1.1)));
  const text = new TextDecoder().decode(await pipeLimited(fromBase64(d.z), new DecompressionStream('gzip'), limit));
  if (tooManyValues(text)) throw new Error('too_big_unpacked'); // refused before JSON.parse builds millions of objects
  return JSON.parse(text);
}

/** Share of the account's room in use, 0..1+ (above 1 = too big to save). null when not known yet. */
export const usageOf = (bytes) => (Number.isFinite(bytes) && bytes >= 0 ? bytes / MAX_SYNC_BYTES : null);

/** True when app version `a` is newer than `b` ("1.49.0" > "1.48.2"). Unknown or malformed: false. */
export function newerApp(a, b) {
  const parse = (v) => (/^\d+(\.\d+)*$/.test(String(v ?? '')) ? String(v).split('.').map(Number) : null);
  const x = parse(a), y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d > 0; }
  return false;
}
