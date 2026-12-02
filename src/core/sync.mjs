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

export const tooBig = (json) => new TextEncoder().encode(json).length > MAX_SYNC_BYTES;

/** True when app version `a` is newer than `b` ("1.49.0" > "1.48.2"). Unknown or malformed: false. */
export function newerApp(a, b) {
  const parse = (v) => (/^\d+(\.\d+)*$/.test(String(v ?? '')) ? String(v).split('.').map(Number) : null);
  const x = parse(a), y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d > 0; }
  return false;
}

/* ---- Slim sync (OUR DESIGN, v1.55, performance thread) ----
 * The account copy is the whole snapshot, sent again on every change, and the server caps it (MAX_SYNC_BYTES). About a third
 * of a posted workout is numbers the app works out again from the sets anyway (recalcAll in post.mjs: rating, 1RM, metric,
 * record flags). They are left out of the upload, and the workout is marked `slim`; a phone that receives slim
 * workouts works them out again when it starts (store.js, rehydrateSlim) and keeps the full copy itself. The backup file
 * stays full. Older apps never read a slim copy: a newer app wrote it, so they stop at 'old-app' (newerApp above). */
export const COMPUTED_SET_FIELDS = ['metric', 'oneRM', 'rating', 'prFirst', 'prWeekly', 'prAllTime'];

/** A copy of the snapshot without what can be computed again. Never changes `data`. */
export function slimForSync(data) {
  if (!data || !Array.isArray(data.workouts)) return data;
  const workouts = data.workouts.map((w) => {
    if (!w || !Array.isArray(w.entries)) return w;
    const entries = w.entries.map((e) => (Array.isArray(e?.sets) ? { ...e, sets: e.sets.map((s) => {
      if (!s || typeof s !== 'object') return s;
      const out = { ...s };
      for (const k of COMPUTED_SET_FIELDS) delete out[k];
      if (out.done) delete out.touched; // only an unfinished set of a live workout needs it
      return out;
    }) } : e));
    return { ...w, entries, slim: 1 }; // stats stay: small, and their duration cannot always be worked out again
  });
  return { ...data, workouts };
}

export const hasSlim = (workouts) => (workouts ?? []).some((w) => w?.slim);
