// Draft persistence helpers: pick the newest of two copies (IndexedDB vs localStorage mirror) and migrate old shapes.
import { SCHEMA_VERSION, saneSetValue } from './workout.mjs';

/**
 * Security nightly 2026-12-25 (OUR DESIGN): a stored object with its own "toString" / "valueOf" key ({"toString":1,"valueOf":1}) throws on every
 * + or comparison, and one such value in an imported or synced copy stopped the app from opening for good. Real data never has these keys, so they
 * are removed from everything read from storage, a file or the account. Returns the same object when there was nothing to remove.
 */
export function stripCoercers(v, depth = 0) {
  if (!v || typeof v !== 'object') return v;
  const arr = Array.isArray(v);
  if (!arr) { const p = Object.getPrototypeOf(v); if (p !== Object.prototype && p !== null) return v; } // Blob and friends stay as they are
  if (depth > 64) return null;
  let out = v;
  for (const k of Object.keys(v)) {
    const drop = !arr && (k === 'toString' || k === 'valueOf');
    const x = drop ? undefined : stripCoercers(v[k], depth + 1);
    if (!drop && x === v[k]) continue;
    if (out === v) out = arr ? v.slice() : { ...v };
    if (drop) delete out[k]; else out[k] = x;
  }
  return out;
}

export function migrateWorkout(w) {
  if (!w || typeof w !== 'object') return null;
  const out = { ...stripCoercers(w) };
  // Security round 2026-12-07 (OUR DESIGN): a broken entries/sets shape (bad backup or sync) must never stop the app from opening.
  const list = (v) => (Array.isArray(v) ? v : []);
  out.entries = list(out.entries).filter((e) => e && typeof e === 'object' && !Array.isArray(e)).map((e) => ({ ...e, sets: list(e.sets).filter((x) => x && typeof x === 'object' && !Array.isArray(x)) }));
  if (!Number.isInteger(out.schemaVersion)) out.schemaVersion = 0;
  // 0 -> 1: sets gained explicit idx/type/done; entries gained restSec
  if (out.schemaVersion < 1) {
    out.entries = (out.entries ?? []).map((e) => ({
      supersetGroup: null, notes: '', restSec: 90, ...e,
      sets: (e.sets ?? []).map((s, i) => ({ idx: i, type: 'normal', weight: null, reps: null, done: false, ...s })),
    }));
    out.schemaVersion = 1;
  }
  out.entries ??= [];
  // Heal absurd numbers saved before the limits existed (they froze the app on open).
  out.entries = out.entries.map((e) => ({ ...e, sets: (e.sets ?? []).map((s) => {
    const bad = (k) => s[k] != null && saneSetValue(k, Number(s[k])) == null;
    return bad('weight') || bad('reps') ? { ...s, weight: bad('weight') ? null : s.weight, reps: bad('reps') ? null : s.reps } : s;
  }) }));
  out.schemaVersion = SCHEMA_VERSION;
  return out;
}

export function newestDraft(a, b) {
  const x = migrateWorkout(a), y = migrateWorkout(b);
  if (!x) return y;
  if (!y) return x;
  return (y.updatedMs ?? 0) > (x.updatedMs ?? 0) ? y : x;
}
