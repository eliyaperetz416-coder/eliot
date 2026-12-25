// Saved workouts ("routines"), folders, templates and starting a workout from them. Pure.
import { uid, newWorkout, newSet, cleanSupersets } from './workout.mjs';
import { defaultRestSec, clampRest } from './timer.mjs';
import { cleanBar, barsFor, entryBar } from './bars.mjs';
import { capText, NAME_MAX } from './backup.mjs';

export const ROUTINE_VERSION = 1;
export const DEFAULT_ENTRY = Object.freeze({ sets: 3, repsMin: 8, repsMax: 12 });

export function newRoutine({ name = '', folderId = null, now = Date.now() } = {}) {
  return { id: uid(), schemaVersion: ROUTINE_VERSION, name, folderId, notes: '', entries: [], createdMs: now, updatedMs: now };
}
export function newFolder(name, now = Date.now()) { return { id: uid(), name: String(name).trim(), createdMs: now }; }

/** Planned numbers from any source (a friend's shared plan, a template) always fit what a saved workout allows (2026-12-18, OUR DESIGN). */
function fitEntry(e) {
  const n = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);
  e.sets = n(e.sets, 1, 10, DEFAULT_ENTRY.sets);
  e.repsMin = n(e.repsMin, 1, 60, DEFAULT_ENTRY.repsMin);
  e.repsMax = Math.max(e.repsMin, n(e.repsMax, 1, 60, DEFAULT_ENTRY.repsMax));
  e.restSec = clampRest(Number.isFinite(e.restSec) ? e.restSec : 90);
  e.weight = cleanWeight(e.weight);
  // the bar of a saved exercise (OUR DESIGN, 2026-12-23): missing = "as last time", null = the standard bar, else a bar id (checked against the exercise when used)
  if (e.bar !== undefined && e.bar !== null && (typeof e.bar !== 'string' || e.bar.length > 40)) delete e.bar;
  return e;
}
export function routineEntry(ex, patch = {}) {
  return fitEntry({ id: uid(), exerciseId: ex.id, sets: DEFAULT_ENTRY.sets, repsMin: DEFAULT_ENTRY.repsMin, repsMax: DEFAULT_ENTRY.repsMax, restSec: defaultRestSec(ex), weight: null, notes: '', ...patch });
}

export function addToRoutine(r, exercises, now = Date.now()) {
  for (const ex of exercises) r.entries.push(routineEntry(ex));
  r.updatedMs = now;
  return r;
}
/** Optional planned weight in kg: a number from 0 to 1000 (two decimals), or null for "use what I lifted last time". */
export function cleanWeight(v) {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(1000, Math.round(n * 100) / 100);
}
/**
 * Warm-up sets planned ahead (v1.52, a friend's request: before, warm-ups could only be added during the workout). OUR DESIGN.
 * Each warm-up is { weight: kg | null, reps }. weight null = automatic: a share of the working weight, rounded to 2.5 kg.
 * The shares grow towards the working weight (1 set: 50 %; 2: 40/70 %; 3: 40/60/80 %; 4: 30/50/70/85 %), reps go down.
 */
export const MAX_WARMUPS = 4;
const WARMUP_PCTS = { 1: [50], 2: [40, 70], 3: [40, 60, 80], 4: [30, 50, 70, 85] };
export const warmupPcts = (n) => WARMUP_PCTS[n] ?? [];
export const warmupRepsFor = (pct) => (pct <= 50 ? 10 : pct <= 70 ? 6 : 3);
/** The automatic weight of a warm-up: pct % of the working weight, rounded to 2.5 kg (at least 2.5), or null when there is none. */
export function warmupWeight(base, pct) {
  if (!(base > 0) || !(pct > 0)) return null;
  return Math.max(2.5, Math.round((base * pct) / 100 / 2.5) * 2.5);
}
function cleanWarmups(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, MAX_WARMUPS).map((w) => ({ weight: cleanWeight(w?.weight), reps: Math.min(30, Math.max(1, Math.round(Number(w?.reps) || 1))) }));
}
/** Sets how many warm-ups an exercise has; ones you already edited stay, new ones are automatic. */
export function setWarmupCount(r, entryId, n, now = Date.now()) {
  const e = r.entries.find((x) => x.id === entryId);
  if (!e) throw new Error('entry not found');
  const count = Math.min(MAX_WARMUPS, Math.max(0, Math.round(n)));
  const pcts = warmupPcts(count), old = e.warmups ?? [];
  e.warmups = pcts.map((pct, i) => (old[i] && old.length === count ? old[i] : { weight: old[i]?.weight ?? null, reps: warmupRepsFor(pct) }));
  r.updatedMs = now;
  return e;
}
export function updateWarmup(r, entryId, i, patch, now = Date.now()) {
  const e = r.entries.find((x) => x.id === entryId);
  if (!e?.warmups?.[i]) throw new Error('warm-up not found');
  e.warmups[i] = cleanWarmups([{ ...e.warmups[i], ...patch }])[0];
  r.updatedMs = now;
  return e;
}

/** Notes of a saved workout or one of its exercises stay short (nightly 2026-12-20, OUR DESIGN). */
export const MAX_NOTE = 2000;
export const cleanRoutineNote = (v) => (typeof v === 'string' ? v.slice(0, MAX_NOTE) : '');

export function updateEntry(r, entryId, patch, now = Date.now()) {
  const e = r.entries.find((x) => x.id === entryId);
  if (!e) throw new Error('entry not found');
  const next = fitEntry({ ...e, ...patch });
  if ('notes' in next) next.notes = cleanRoutineNote(next.notes);
  next.warmups = cleanWarmups(next.warmups);
  Object.assign(e, next);
  r.updatedMs = now;
  return e;
}
/**
 * Pick the bar or handle of a saved exercise (OUR DESIGN, 2026-12-23). `bar`: undefined = "as last time", null or a standard bar = the standard one,
 * else the bar id when it fits the exercise. The planned weight belongs to the bar, so a changed bar clears it (it then follows what you lifted last time on that bar).
 * Returns true when the choice changed.
 */
export function setRoutineBar(r, entryId, ex, bar, now = Date.now()) {
  const e = r.entries.find((x) => x.id === entryId);
  if (!e) throw new Error('entry not found');
  const next = bar === undefined ? undefined : cleanBar(ex, bar);
  if (e.bar === next || (next === undefined && e.bar === undefined)) return false;
  if (next === undefined) delete e.bar; else e.bar = next;
  e.weight = null;
  r.updatedMs = now;
  return true;
}
export function removeEntry(r, entryId, now = Date.now()) { r.entries = r.entries.filter((e) => e.id !== entryId); r.updatedMs = now; }
export function moveEntry(r, entryId, dir, now = Date.now()) {
  const i = r.entries.findIndex((e) => e.id === entryId), j = i + dir;
  if (i < 0 || j < 0 || j >= r.entries.length) return false;
  [r.entries[i], r.entries[j]] = [r.entries[j], r.entries[i]];
  r.updatedMs = now;
  return true;
}
export function duplicateRoutine(r, now = Date.now(), suffix = ' (copy)') {
  const copy = structuredClone(r);
  copy.id = uid(); copy.name = `${r.name}${suffix}`.trim(); copy.createdMs = now; copy.updatedMs = now;
  copy.entries = copy.entries.map((e) => ({ ...e, id: uid() }));
  return copy;
}
export function renameFolder(f, name) { f.name = String(name).trim(); return f; }
/** Deleting a folder keeps its routines: they move to the top level. */
export function deleteFolder(folders, routines, folderId) {
  for (const r of routines) if (r.folderId === folderId) r.folderId = null;
  return folders.filter((f) => f.id !== folderId);
}
export function moveToFolder(r, folderId, now = Date.now()) { r.folderId = folderId; r.updatedMs = now; }

/** [{folder|null, routines}] sorted by folder name; loose routines first. */
export function groupByFolder(folders, routines) {
  const by = (id) => routines.filter((r) => (r.folderId ?? null) === id).sort((a, b) => a.createdMs - b.createdMs);
  const out = [{ folder: null, routines: by(null) }];
  for (const f of [...folders].sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')))) out.push({ folder: f, routines: by(f.id) });
  return out.filter((g, i) => i === 0 || g.routines.length || true);
}

/**
 * The weight follows the EXERCISE, not the saved workout (Elia 2026-12-23, OUR DESIGN): a planned weight never starts lower than
 * the heaviest working set of the last time this exercise was done, in any workout. Without a planned weight, nothing changes.
 */
export function followLast(planned, prev) {
  if (planned == null) return null;
  const top = Math.max(0, ...prev.filter((s) => s.type !== 'warmup').map((s) => Number(s.weight) || 0));
  return top > planned ? cleanWeight(top) : planned;
}

/**
 * A live-workout draft from planned entries. Prefills weights/reps from the previous performance of each exercise
 * (editable). `suggest(entry)` may return { weight, target } to override (used by generated plans).
 */
/** Security nightly 2026-12-18 (OUR DESIGN): sets from synced / imported data are clamped to 1..20 before any set is built. */
const setsCount = (n) => Math.min(20, Math.max(1, Math.round(Number(n)) || 1));
export function draftFromEntries(entries, { name = '', routineId = null, planDayId = null, now = Date.now(), previous = () => [], suggest = null } = {}) {
  // `previous(exerciseId, bar)`: bar is undefined for "as last time" (any bar), null for the standard bar, else the bar id
  const w = newWorkout({ now, name, routineId, planDayId });
  for (const e of entries) {
    const prev = previous(e.exerciseId, e.bar).filter((s) => s.type !== 'warmup'); // working sets follow last time's working sets, not its warm-ups
    const sg = suggest?.(e) ?? null;
    const planned = followLast(cleanWeight(e.weight), prev);
    const warm = cleanWarmups(e.warmups);
    const pcts = warmupPcts(warm.length);
    // warm-ups first (their automatic weight follows the working weight of the first set)
    const base = sg ? sg.weight : planned ?? prev[0]?.weight ?? null;
    const warmSets = warm.map((w, i) => newSet(i, { type: 'warmup', weight: w.weight ?? warmupWeight(base, pcts[i]), reps: w.reps }));
    const sets = [...warmSets, ...Array.from({ length: setsCount(e.sets) }, (_, i) => {
      const p = prev[i] ?? prev[prev.length - 1];
      const weight = sg ? sg.weight : planned ?? p?.weight ?? null;
      const reps = sg ? null : p?.reps ?? null;
      return newSet(warmSets.length + i, { weight: weight ?? null, reps: reps ?? null });
    })];
    const entry = { id: uid(), exerciseId: e.exerciseId, ...(e.bar === null || typeof e.bar === 'string' ? { bar: e.bar } : {}), supersetGroup: null, restSec: e.restSec, notes: e.notes ?? '', sets };
    entry.target = { repsMin: e.repsMin, repsMax: e.repsMax, sets: setsCount(e.sets), ...(sg ? { action: sg.action, find: sg.action === 'find' } : {}) };
    w.entries.push(entry);
  }
  return w;
}

/**
 * After a workout that was started from a saved workout is posted: raise the PLANNED weight of an exercise when you lifted more.
 * Only exercises that have a planned weight are touched (an empty one already follows your last session), and it never goes down
 * (a lighter day does not lower the plan). The new weight is the heaviest working set of that exercise in the workout.
 * Returns the changes: [{ exerciseId, from, to }]. Mutates the routine.
 */
/**
 * The workout entry that belongs to a saved entry: same exercise, not matched before. A saved entry with a bar of its own only matches an entry done
 * with that bar when `strict` (a weight lifted with another bar says nothing about this one). Without a bar of its own it matches the first one.
 * Not strict (for saving the bar back): the entry of that exercise you actually did sets in, whatever the bar.
 */
function matchEntry(saved, workout, used, strict) {
  const sameEx = (e, i) => !used.has(i) && e.exerciseId === saved.exerciseId;
  if (saved.bar !== undefined) {
    const exact = workout.entries.findIndex((e, i) => sameEx(e, i) && (e.bar ?? null) === saved.bar);
    if (exact >= 0 || strict) return exact;
    return workout.entries.findIndex((e, i) => sameEx(e, i) && e.sets.some((s) => s.done && s.type !== 'warmup'));
  }
  return workout.entries.findIndex((e, i) => sameEx(e, i));
}

/**
 * After posting a workout started from a saved workout: a saved exercise that has its own bar takes the bar you finished with (OUR DESIGN, 2026-12-23,
 * "change it in the middle of the workout and it is saved"). Its planned weight is cleared, because it belonged to the old bar. `byId` is the library.
 * Returns [{ exerciseId, from, to }] with bar ids (null = standard). Mutates the routine.
 */
export function syncRoutineBars(routine, workout, byId, now = Date.now()) {
  const changes = [];
  const used = new Set();
  for (const entry of routine.entries) {
    if (entry.bar === undefined) continue;
    const idx = matchEntry(entry, workout, used, false);
    if (idx < 0) continue;
    used.add(idx);
    const we = workout.entries[idx];
    if (!we.sets.some((s) => s.done && s.type !== 'warmup')) continue;
    const to = cleanBar(byId[entry.exerciseId], we.bar);
    if (to !== entry.bar) { changes.push({ exerciseId: entry.exerciseId, from: entry.bar, to }); entry.bar = to; entry.weight = null; }
  }
  if (changes.length) routine.updatedMs = now;
  return changes;
}

export function bumpPlannedWeights(routine, workout, now = Date.now()) {
  const changes = [];
  const used = new Set();
  for (const entry of routine.entries) {
    const planned = cleanWeight(entry.weight);
    if (planned == null) continue;
    const idx = matchEntry(entry, workout, used, true);
    if (idx < 0) continue;
    used.add(idx);
    // nightly 2026-12-25 (OUR DESIGN): never write a planned weight the account would refuse (a crafted copy can hold a 5000 kg set)
    const top = cleanWeight(Math.max(0, ...workout.entries[idx].sets.filter((s) => s.done && s.type !== 'warmup' && s.weight > 0).map((s) => s.weight))) ?? 0;
    if (top > planned) { entry.weight = top; changes.push({ exerciseId: entry.exerciseId, from: planned, to: top }); }
  }
  if (changes.length) routine.updatedMs = now;
  return changes;
}

/**
 * The same raise in EVERY saved workout that plans a lower weight for an exercise you just lifted (the weight follows the exercise).
 * `routines` = all saved workouts; `workout` = the posted one. `sameBar(entry)` (optional) says whether a workout entry was done with the
 * bar the saved workouts open with (a rope weight must not raise a straight-bar plan); entries it refuses are skipped.
 * Returns [{ routine, changes }] for the saved workouts that changed, the one the workout started from first. Mutates them.
 */
export function bumpAllPlannedWeights(routines, workout, { now = Date.now(), sameBar = () => true } = {}) {
  const eligible = { ...workout, entries: workout.entries.filter((e) => sameBar(e)) };
  const out = [];
  for (const r of routines) {
    const changes = bumpPlannedWeights(r, eligible, now);
    if (changes.length) out.push({ routine: r, changes });
  }
  return out.sort((a, b) => (b.routine.id === workout.routineId) - (a.routine.id === workout.routineId));
}

/**
 * Exercises of a workout you did not get to (no working set ticked), as saved-workout entries, so you can make them up
 * another day in a one-time workout (OUR DESIGN). Weight and reps targets are kept; nothing is saved as a routine.
 */
export function missedEntries(workout) {
  const out = [];
  for (const e of workout.entries) {
    const working = e.sets.filter((s) => s.type !== 'warmup');
    if (!working.length || working.some((s) => s.done)) continue;
    const reps = working.map((s) => s.reps).filter((r) => r > 0);
    const weight = working.map((s) => s.weight).find((x) => x > 0) ?? null;
    out.push({
      exerciseId: e.exerciseId, sets: working.length,
      repsMin: e.target?.repsMin ?? (reps.length ? Math.min(...reps) : 8), repsMax: e.target?.repsMax ?? (reps.length ? Math.max(...reps) : 12),
      restSec: e.restSec, weight, notes: '', ...(e.bar !== undefined ? { bar: e.bar } : {}),
    });
  }
  return out;
}

/* ---------- from History (OUR DESIGN, 24.12): "do it again" and "save as saved workout" ---------- */
const repeatable = (workout, byId) => workout.entries.filter((e) => e.sets.length && byId[e.exerciseId]);
/**
 * A finished workout as planned entries: the same exercises in the same order, with the same number of sets, warm-ups, bar and rest.
 * No planned weight, so it always follows what you lifted last (on that bar). Warm-up weights are automatic.
 */
export function entriesFromWorkout(workout, byId) {
  return repeatable(workout, byId).map((e) => {
    const ex = byId[e.exerciseId];
    const work = e.sets.filter((s) => s.type !== 'warmup');
    const reps = work.map((s) => s.reps).filter((r) => r > 0);
    return {
      exerciseId: e.exerciseId, sets: work.length || 1,
      repsMin: reps.length ? Math.min(...reps) : DEFAULT_ENTRY.repsMin, repsMax: reps.length ? Math.max(...reps) : DEFAULT_ENTRY.repsMax,
      restSec: e.restSec, weight: null, notes: '',
      warmups: cleanWarmups(e.sets.filter((s) => s.type === 'warmup').map((s) => ({ weight: null, reps: s.reps || warmupRepsFor(50) }))),
      ...(barsFor(ex).length ? { bar: entryBar(e, ex) } : {}),
    };
  });
}
/** The saved workout made from a finished one. Supersets are not kept: a saved workout has none. */
export function routineFromWorkout(workout, byId, { name = '', now = Date.now() } = {}) {
  const r = newRoutine({ name: capText(name, NAME_MAX), now });
  r.entries = entriesFromWorkout(workout, byId).map((e) => routineEntry(byId[e.exerciseId], e));
  return r;
}
/** A live draft that does a finished workout again, with its supersets and its drop / failure sets. */
export function againDraft(workout, byId, opts = {}) {
  const src = repeatable(workout, byId);
  const w = draftFromEntries(entriesFromWorkout(workout, byId), { name: capText(workout.name, NAME_MAX), ...opts });
  const groups = new Map();
  w.entries.forEach((e, i) => {
    const types = src[i].sets.filter((s) => s.type !== 'warmup').map((s) => s.type);
    e.sets.filter((s) => s.type !== 'warmup').forEach((s, k) => { if (types[k]) s.type = types[k]; });
    const g = src[i].supersetGroup;
    if (g) { if (!groups.has(g)) groups.set(g, uid()); e.supersetGroup = groups.get(g); }
  });
  cleanSupersets(w);
  return w;
}
