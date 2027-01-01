// Backup file format, validation and merge rules. Pure: no DOM, no storage (see src/ui/backup.js).
import { cleanNotes } from './notes.mjs';
import { mergeGoals, GOALS_MAX } from './goals.mjs';
import { stripCoercers } from './draft.mjs';
import { MAX_REWARDED_PER_DAY, XP_SHAKE_MULTIPLIER, workoutRewards } from './game.mjs';
import { MILESTONES } from './streak.mjs';
import { cleanUnlocked } from './achievements.mjs';
const ACHIEVEMENT_REWARD_MAX = 500; // the biggest single achievement reward in src/data/achievements.json
export const DELETED_KEEP = 500; // OUR DESIGN: the newest 500 deleted workout ids are remembered
export const BACKUP_FORMAT = 'demigod-backup';
export const BACKUP_VERSION = 1;
export const EXPORT_REMINDER_DAYS = 28; // OUR DESIGN: nag after 4 weeks without a backup
const DAY = 86400000;

/** cyrb53: small, fast, non-cryptographic hash. It only detects damaged or hand-edited files. */
export function checksum(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

export const EMPTY_DATA = Object.freeze({ profile: null, bodyweight: [], workouts: [], routines: [], folders: [], plans: [], custom: [], blobs: {}, game: null, settings: {}, renames: {}, requests: [], bases: {}, notes: {}, model: null, schedule: null, crew: null, deleted: { workouts: [] } });
const ARRAYS = ['bodyweight', 'workouts', 'routines', 'folders', 'plans', 'custom', 'requests'];

export function buildBackup({ data, appVersion, now }) {
  const d = { ...EMPTY_DATA, ...data };
  return { format: BACKUP_FORMAT, schemaVersion: BACKUP_VERSION, appVersion, exportedAt: now, checksum: checksum(JSON.stringify(d)), data: d };
}

const RESERVED_IDS = new Set(['__proto__', 'constructor', 'prototype']);
/** Own exercise names (renames) as the app makes them: { id: { he?, en? } }, each name text up to 60 characters.
 *  Security nightly 2026-12-20 (OUR DESIGN): a copy with a number or object as a name made Ranks "sort by name" throw at every redraw. */
export const RENAME_MAX = 60;
export const renamesOk = (r) => r == null || (typeof r === 'object' && !Array.isArray(r) && Object.entries(r).every(([id, v]) => !RESERVED_IDS.has(id)
  && v && typeof v === 'object' && !Array.isArray(v) && ['he', 'en'].every((l) => v[l] == null || (typeof v[l] === 'string' && v[l].length <= RENAME_MAX))));
/** Heals values already stored: keeps only real text names (trimmed to 60), drops the rest. */
export function cleanRenames(r) {
  const out = {};
  if (!r || typeof r !== 'object' || Array.isArray(r)) return out;
  for (const id of Object.keys(r).slice(0, 2000)) {
    const v = r[id];
    if (RESERVED_IDS.has(id) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
    const o = {};
    for (const l of ['he', 'en']) if (typeof v[l] === 'string' && v[l].trim()) o[l] = v[l].trim().slice(0, RENAME_MAX);
    if (o.he || o.en) out[id] = o;
  }
  return out;
}
/** A saved base weight (kg) must be a real number; same for the whole map. */
export const basesOk = (b) => b == null || (typeof b === 'object' && !Array.isArray(b) && Object.entries(b).every(([id, v]) => !RESERVED_IDS.has(id) && Number.isFinite(v) && v >= 0 && v < 1000));

/** True when `d` has the shape of our data (a backup's data, or the snapshot that comes down from the account). */
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const objList = (v) => Array.isArray(v) && v.every(isObj);
/** A folder the screens can read: an id and a text name (security nightly 2026-12-14, OUR DESIGN). */
export const NAME_MAX = 100, NOTES_MAX = 2000, WARMUPS_MAX = 4;
// Security nightly 2026-12-18 (OUR DESIGN): a name or note must be TEXT of a sane length. A number or object as a saved workout's name made
// leaving its editor throw (r.name.trim), and a 5 MB name was drawn in every list. Real names (Hebrew, emoji) are far below the caps.
const textOk = (v, max) => v == null || (typeof v === 'string' && v.length <= max);
export const capText = (v, max) => (typeof v === 'string' ? (v.length <= max ? v : v.slice(0, max).replace(/[\ud800-\udbff]$/, '')) : v == null ? '' : typeof v === 'number' || typeof v === 'boolean' ? String(v).slice(0, max) : '');
export const folderOk = (f) => isObj(f) && typeof f.id === 'string' && typeof f.name === 'string' && f.name.length <= NAME_MAX;
const warmupsOk = (w) => w == null || (Array.isArray(w) && w.length <= WARMUPS_MAX && w.every(isObj));
const entryTextOk = (e) => textOk(e.notes, NOTES_MAX) && warmupsOk(e.warmups) && barTextOk(e.bar); // bar: plan days too (nightly 2026-12-25)
/**
 * Security nightly 2026-12-25 (OUR DESIGN): a finished workout's name and notes were never checked, so a name like {"toString":1} made History crash for good.
 * They are REPAIRED to capped text (never refused), on load and on import / sync; a too-long bar text is dropped. Returns the same object when nothing was wrong.
 */
export function repairWorkout(w) {
  if (!isObj(w)) return w;
  return repairTexts(repairValues(stripCoercers(w)));
}
/**
 * Security nightly 2026-12-25 (OUR DESIGN): the numbers of a finished workout (stats, sets, rewards, WOD result) are summed and compared all over the
 * app. A value that is not a number is zeroed or emptied (never refused); real old data has numbers and comes back unchanged (the same object).
 */
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const toNum = (v, dflt) => (isNum(v) && Math.abs(v) <= 1e13 ? v : typeof v === 'string' && v.trim() && isNum(Number(v)) && Math.abs(Number(v)) <= 1e13 ? Number(v) : dflt);
/** Copy of `o` with fixes for the listed keys that are present (not null) and not a sane number; `o` itself when none. */
function numbers(o, keys, dflt) {
  let out = o;
  for (const k of keys) {
    if (o[k] == null) continue;
    const n = toNum(o[k], dflt);
    if (n !== o[k]) { if (out === o) out = { ...o }; out[k] = n; }
  }
  return out;
}
function repairValues(w) {
  let out = w;
  const put = (k, v) => { if (v === out[k]) return; if (out === w) out = { ...w }; if (v === undefined) delete out[k]; else out[k] = v; };
  if (w.stats != null) put('stats', isObj(w.stats) ? numbers(w.stats, ['volume', 'workingSets', 'prs', 'durationSec'], 0) : undefined);
  for (const k of ['startedMs', 'endedMs', 'createdMs', 'updatedMs']) if (w[k] != null) put(k, toNum(w[k], k === 'startedMs' ? 0 : toNum(w.startedMs, 0)));
  if (w.dateKey != null && typeof w.dateKey !== 'string') put('dateKey', undefined);
  if (w.rewards != null) {
    let r = isObj(w.rewards) ? numbers(w.rewards, ['xp', 'xpBase', 'drachmas', 'drachmasBase', 'streak', 'levelBefore', 'levelAfter', 'achievementDrachmas'], 0) : undefined;
    if (r && r.milestones != null && !(objList(r.milestones) && r.milestones.every((m) => isNum(m.days) && isNum(m.drachmas)))) r = { ...r, milestones: [] };
    for (const k of ['achievements', 'questsCompleted']) if (r && r[k] != null && !(Array.isArray(r[k]) && r[k].every((x) => typeof x === 'string'))) r = { ...r, [k]: [] };
    put('rewards', r);
  }
  if (w.wod != null) {
    let d = isObj(w.wod) && typeof w.wod.id === 'string' && isObj(w.wod.score) && typeof w.wod.score.type === 'string' ? w.wod : undefined;
    if (d) {
      const score = numbers(d.score, ['seconds', 'rounds', 'reps'], 0);
      if (score !== d.score) d = { ...d, score };
      for (const k of ['name', 'kind', 'division']) if (!textOk(d[k], NAME_MAX)) d = { ...d, [k]: capText(d[k], NAME_MAX) };
    }
    put('wod', d);
  }
  if (Array.isArray(w.entries)) {
    let changed = false;
    const entries = w.entries.filter((e) => { const ok = !isObj(e) || e.exerciseId == null || typeof e.exerciseId === 'string'; if (!ok) changed = true; return ok; }).map((e) => {
      if (!isObj(e) || !Array.isArray(e.sets)) return e;
      let touched = false;
      const sets = e.sets.map((s) => {
        if (!isObj(s)) return s;
        let o = s;
        for (const k of ['weight', 'reps', 'metric', 'oneRM', 'rating', 'bwAtSet', 'doneAt', 'idx']) if (o[k] != null && typeof o[k] === 'object') o = { ...o, [k]: null };
        if (o !== s) touched = true;
        return o;
      });
      const next = numbers(e, ['restSec'], 90);
      if (!touched && next === e) return e;
      changed = true;
      return { ...next, sets };
    });
    if (changed) put('entries', entries);
  }
  return out;
}
function repairTexts(w) {
  const badText = (o, k, max) => !textOk(o[k], max);
  const badEntry = (e) => isObj(e) && (badText(e, 'notes', NOTES_MAX) || !barTextOk(e.bar));
  if (!badText(w, 'name', NAME_MAX) && !badText(w, 'notes', NOTES_MAX) && !(Array.isArray(w.entries) && w.entries.some(badEntry))) return w;
  const out = { ...w };
  if (badText(w, 'name', NAME_MAX)) out.name = capText(w.name, NAME_MAX);
  if (badText(w, 'notes', NOTES_MAX)) out.notes = capText(w.notes, NOTES_MAX);
  if (Array.isArray(w.entries)) out.entries = w.entries.map((e) => {
    if (!badEntry(e)) return e;
    const o = { ...e };
    if (badText(o, 'notes', NOTES_MAX)) o.notes = capText(o.notes, NOTES_MAX);
    if (!barTextOk(o.bar)) delete o.bar;
    return o;
  });
  return out;
}
/**
 * Security nightly 2026-12-18 (OUR DESIGN): a planned entry's numbers were never checked, so sets = 1e9 froze the app when the workout
 * was started. Sets are a whole number 1..20, reps 0..1000, rest 0..3600 s, planned weight empty or 0..2000 kg; a missing field is fine (some older entries have no sets).
 * Lists are capped (entries per saved workout / plan day 100, plan days and done list 200), far above any real plan.
 */
const MAX_ROUTINE_ENTRIES = 100, MAX_PLAN_DAYS = 200;
const numIn = (v, lo, hi) => v == null || (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi);
export const entryOk = (e) => (e.sets == null || (Number.isInteger(e.sets) && e.sets >= 1 && e.sets <= 20)) && numIn(e.repsMin, 0, 1000) && numIn(e.repsMax, 0, 1000)
  && numIn(e.restSec, 0, 3600) && numIn(e.weight, 0, 2000);
/**
 * Repair instead of delete (2026-12-18 round 2, OUR DESIGN): a saved workout or plan whose shape is fine but whose numbers or texts are out of range
 * (e.g. a friend's shared plan with 0 sets, or a number as a name) gets them clamped / turned into capped text, so the person keeps it.
 */
const fix = (v, lo, hi, dflt) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);
/** Text part of the repair: notes become capped text, warm-ups a short list of objects. */
const fixEntry = ({ bar, ...e }) => ({ ...e, ...(bar !== undefined && barTextOk(bar) ? { bar } : {}), ...(e.notes != null ? { notes: capText(e.notes, NOTES_MAX) } : {}), ...(e.warmups != null ? { warmups: Array.isArray(e.warmups) ? e.warmups.filter(isObj).slice(0, WARMUPS_MAX) : [] } : {}) });
export const repairEntry = (e) => {
  const o = fixEntry(e);
  if (o.sets != null) o.sets = Math.round(fix(o.sets, 1, 20, 3));
  for (const k of ['repsMin', 'repsMax']) if (o[k] != null) o[k] = fix(o[k], 0, 1000, k === 'repsMin' ? 8 : 12);
  if (o.restSec != null) o.restSec = fix(o.restSec, 0, 3600, 90);
  if (o.weight != null) o.weight = fix(o.weight, 0, 2000, null);
  return o;
};
const repairList = (l) => l.slice(0, MAX_ROUTINE_ENTRIES).map(repairEntry);
/** Returns a repaired copy, or null when the id/shape is broken (then it is dropped). */
export const repairRoutine = (r) => (isObj(r) && typeof r.id === 'string' && objList(r.entries)
  ? { ...r, name: capText(r.name, NAME_MAX), notes: capText(r.notes, NOTES_MAX), entries: repairList(r.entries) } : null);
export const repairPlan = (p) => (isObj(p) && typeof p.id === 'string' && objList(p.days) && Array.isArray(p.done) && p.days.every((d) => objList(d.entries))
  ? { ...p, ...(p.name != null ? { name: capText(p.name, NAME_MAX) } : {}),
    days: p.days.slice(0, MAX_PLAN_DAYS).map((d) => ({ ...d, ...(d.name != null ? { name: capText(d.name, NAME_MAX) } : {}), ...(d.nameKey != null ? { nameKey: capText(d.nameKey, NAME_MAX) } : {}), entries: repairList(d.entries) })),
    done: p.done.filter((x) => typeof x === 'string').slice(0, MAX_PLAN_DAYS),
    warnings: (Array.isArray(p.warnings) ? p.warnings : []).filter((x) => typeof x === 'string').map((x) => x.slice(0, 100)).slice(0, 50) } : null);
export const repairFolder = (f) => (isObj(f) && typeof f.id === 'string' ? { ...f, name: capText(f.name, NAME_MAX) } : f);
export const profileNameOk = (n) => n == null || (typeof n === 'string' && n.length <= 40);
/** A saved workout (routine) the screens can read: an id, a list of entries, sane texts and numbers. */
export const routineOk = (r) => isObj(r) && typeof r.id === 'string' && objList(r.entries) && textOk(r.name, NAME_MAX) && textOk(r.notes, NOTES_MAX)
  && r.entries.length <= MAX_ROUTINE_ENTRIES && r.entries.every((e) => entryOk(e) && entryTextOk(e));
/** A plan the screens can read: an id, days that each have a list of entries, and a list of done day ids. */
export const planOk = (p) => isObj(p) && typeof p.id === 'string' && textOk(p.name, NAME_MAX) && objList(p.days) && p.days.length <= MAX_PLAN_DAYS
  && p.days.every((d) => textOk(d.name, NAME_MAX) && textOk(d.nameKey, NAME_MAX) && objList(d.entries) && d.entries.length <= MAX_ROUTINE_ENTRIES && d.entries.every((e) => entryOk(e) && entryTextOk(e)))
  && Array.isArray(p.done) && p.done.length <= MAX_PLAN_DAYS && p.done.every((x) => typeof x === 'string')
  && (p.warnings == null || (Array.isArray(p.warnings) && p.warnings.length <= 50 && p.warnings.every((x) => typeof x === 'string' && x.length <= 100))); // 2026-12-23 (OUR DESIGN): warnings is a short list of texts when present (an older plan has none: the plan screen and repairPlan cope)

const strList = (v) => v == null || (Array.isArray(v) && v.every((x) => typeof x === 'string'));
const optStr = (v) => v == null || typeof v === 'string';
/** A custom exercise as the app makes it: a "custom-" id, text names, lists of muscle names and of note lines. */
export const customOk = (x) => isObj(x) && typeof x.id === 'string' && /^custom-[\w-]{1,60}$/.test(x.id)
  && optStr(x.nameEn) && optStr(x.nameHe) && optStr(x.equipment) && optStr(x.type) && optStr(x.muscleGroup) && optStr(x.countsLike)
  && strList(x.primaryMuscles) && strList(x.secondaryMuscles) && strList(x.instructionsEn) && strList(x.instructionsHe);

/** The most items of each kind a saved copy may hold (OUR DESIGN, security 17.12). */
export const MAX_COUNTS = Object.freeze({ workouts: 10000, routines: 1000, folders: 500, plans: 500, custom: 1000, bodyweight: 10000, requests: 500 });
const MAX_ENTRIES = 100, MAX_SETS = 200;
/** Security nightly 2026-12-18 (OUR DESIGN): most sets in a whole copy (real accounts ~25,000) (a per-exercise entry cap would break the existing 100x200 maximum shape, so only the total is capped). */
export const MAX_TOTAL_SETS = 60000;

export const MAX_TOTAL_ENTRIES = 50000;
const TIME_MIN = 0, TIME_MAX = 8.64e15; // OUR DESIGN: the widest time a browser can format (tests and old data use tiny values, so no tighter range)
const timeOk = (v) => v == null || (Number.isFinite(v) && v >= TIME_MIN && v <= TIME_MAX);
function timesOk(d) {
  for (const w of d.workouts ?? []) {
    if (!timeOk(w.startedMs) || !timeOk(w.endedMs) || !timeOk(w.createdMs)) return false;
    for (const e of w.entries ?? []) for (const s of e.sets ?? []) if (!timeOk(s.doneAt)) return false;
  }
  for (const e of d.bodyweight ?? []) if (!timeOk(e.ms)) return false;
  for (const x of [...(d.routines ?? []), ...(d.plans ?? [])]) if (!timeOk(x.createdMs)) return false;
  for (const r of d.requests ?? []) if (!timeOk(r.createdMs)) return false;
  return true;
}

/** True when a copy fails validData only because it holds more than the caps allow (an overflow), not because something in it is malformed. */
export function overCaps(d) {
  if (!d || typeof d !== 'object') return false;
  for (const [k, n] of Object.entries(MAX_COUNTS)) if ((d[k]?.length ?? 0) > n) return true;
  if ((d.deleted?.workouts?.length ?? 0) > 600) return true;
  // 2026-12-22 (OUR DESIGN): too many keys in the three maps is also "account full" (not a stuck 'invalid-local')
  for (const k of ['blobs', 'renames', 'bases']) if (d[k] && typeof d[k] === 'object' && Object.keys(d[k]).length > MAP_KEYS_MAX) return true;
  // (2026-12-21) too many exercises / sets inside ONE workout is not "account full": it is a malformed workout the app repairs (clampWorkout), so it is not counted here
  // same totals validData refuses (sets across all workouts, entries across all workouts)
  if ((d.workouts ?? []).reduce((n, w) => n + (w?.entries?.length ?? 0), 0) > MAX_TOTAL_ENTRIES) return true;
  return (d.workouts ?? []).reduce((n, w) => n + (w?.entries ?? []).reduce((m, e) => m + (e?.sets?.length ?? 0), 0), 0) > MAX_TOTAL_SETS;
}
/** Empty-bar weights: a real number from 0 to under 1000 kg, anything else is dropped. */
export function cleanBases(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [id, n] of Object.entries(raw).slice(0, 2000)) if (!RESERVED_IDS.has(id) && typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1000) out[id] = n;
  return out;
}

/**
 * Security nightly 2026-12-23 (OUR DESIGN): free-form parts of a copy (game, schedule, profile, requests, crew, model...) were never looked at, so 20,000 levels
 * of nesting reached IndexedDB and threw for ever. A copy nests at most MAX_DEPTH levels (real data about 8) and holds only plain objects and lists
 * (checked without recursion, so the check itself cannot overflow the stack).
 */
export const MAX_DEPTH = 12;
export function depthOk(root, max = MAX_DEPTH) {
  const stack = [[root, 1]];
  while (stack.length) {
    const [v, dep] = stack.pop();
    if (v == null || typeof v !== 'object') continue;
    if (dep > max) return false;
    if (!Array.isArray(v)) { const pr = Object.getPrototypeOf(v); if (pr !== Object.prototype && pr !== null) { if (v instanceof Blob || v instanceof ArrayBuffer || ArrayBuffer.isView(v)) continue; return false; } }
    for (const x of Array.isArray(v) ? v : Object.values(v)) if (x && typeof x === 'object') stack.push([x, dep + 1]);
  }
  return true;
}

/** The bar or handle of an exercise is a short text (or none); a long string must not ride along in a copy (security nightly 2026-12-24). */
export const barTextOk = (b) => b == null || (typeof b === 'string' && b.length <= 40);

export function validData(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  if (!depthOk(d)) return false;
  const obj = (v) => v == null || (typeof v === 'object' && !Array.isArray(v));
  for (const k of ARRAYS) if (d[k] != null && !Array.isArray(d[k])) return false;
  // Security nightly 2026-12-17 (OUR DESIGN): only the byte size was capped, so ~100,000 tiny workouts fit and froze History for good.
  // Counts far above any real account (about 1,000 workouts) are refused. Generous, so no real account is ever turned away.
  for (const [k, n] of Object.entries(MAX_COUNTS)) if ((d[k]?.length ?? 0) > n) return false;
  if ((d.deleted?.workouts?.length ?? 0) > 600) return false;
  for (const k of ['workouts', 'routines']) for (const w of Array.isArray(d[k]) ? d[k] : []) for (const e of Array.isArray(w?.entries) ? w.entries : []) if (e && !barTextOk(e.bar)) return false;
  for (const k of ['blobs', 'renames', 'bases']) if (d[k] && Object.keys(d[k]).length > 2000) return false;
  if (!obj(d.blobs) || !obj(d.renames) || !obj(d.bases) || !obj(d.notes) || !obj(d.model)) return false;
  if (!renamesOk(d.renames) || !basesOk(d.bases)) return false;
  // goals per exercise: a small map (goals plus removals); what is inside is cleaned when it is read
  if (d.goals != null && (typeof d.goals !== 'object' || Array.isArray(d.goals) || Object.keys(d.goals).length > 2 * GOALS_MAX)) return false;
  if (d.profile != null && typeof d.profile !== 'object') return false;
  // Security nightly 2026-12-18 (OUR DESIGN): a profile name that is not text (number, object) crashed the Profile screen for good. Text up to 40 characters, like the input.
  if (d.profile && !profileNameOk(d.profile.name)) return false;
  for (const w of d.workouts ?? []) if (!w || typeof w.id !== 'string' || !Number.isFinite(w.startedMs)) return false;
  // Security round 2026-12-07 (OUR DESIGN): a workout's entries and sets must be lists of objects, or the app could not open again
  const objs = (v) => v == null || (Array.isArray(v) && v.every((x) => x && typeof x === 'object' && !Array.isArray(x)));
  for (const w of d.workouts ?? []) if (!objs(w.entries) || !(w.entries ?? []).every((e) => objs(e.sets))) return false;
  for (const w of d.workouts ?? []) if ((w.entries?.length ?? 0) > MAX_ENTRIES || (w.entries ?? []).some((e) => (e.sets?.length ?? 0) > MAX_SETS)) return false;
  // Security nightly 2026-12-18 (OUR DESIGN): 2 workouts x 100 entries x 200 sets of one exercise (40,000 sets) froze the recalculation for good
  let totalSets = 0;
  for (const w of d.workouts ?? []) {
    for (const e of w.entries ?? []) totalSets += e.sets?.length ?? 0;
    if (totalSets > MAX_TOTAL_SETS) return false;
  }
  for (const k of ['routines', 'folders', 'plans', 'custom', 'requests']) for (const x of d[k] ?? []) if (!x || typeof x.id !== 'string') return false;
  // Security nightly 2026-12-12 (OUR DESIGN): a saved workout or plan must have its lists, or Today and Plans crash at every start
  for (const f of d.folders ?? []) if (!folderOk(f)) return false;
  for (const r of d.routines ?? []) if (!routineOk(r)) return false;
  for (const p of d.plans ?? []) if (!planOk(p)) return false;
  // Security nightly 2026-12-19 (OUR DESIGN): a time must be a real moment (0 to 8.64e15 ms), or Intl.DateTimeFormat throws on every open
  if (!timesOk(d)) return false;
  // Security nightly 2026-12-19 (OUR DESIGN): at most 50,000 exercises across all workouts (real accounts have a few thousand)
  if ((d.workouts ?? []).reduce((n, w) => n + (w?.entries?.length ?? 0), 0) > MAX_TOTAL_ENTRIES) return false;
  // Security nightly 2026-12-16 (OUR DESIGN): a weight of 1e17 made the Progress chart loop for ever. A bodyweight entry needs a real kg and time.
  for (const e of d.bodyweight ?? []) if (!e || typeof e.dateKeyTime !== 'string' || !(e.kg == null || (Number.isFinite(e.kg) && e.kg > 0 && e.kg < 1000)) || !(e.ms == null || Number.isFinite(e.ms))) return false;
  // two phones (OUR DESIGN, 2026-12-11): the ids of deleted workouts travel with the data so a merge never brings them back
  if (d.deleted != null && (typeof d.deleted !== 'object' || Array.isArray(d.deleted) || (d.deleted.workouts != null && !(Array.isArray(d.deleted.workouts) && d.deleted.workouts.every((x) => typeof x === 'string'))))) return false;
  // Security nightly 2026-12-10 (OUR DESIGN): a day key must be "YYYY-MM-DD" text, or the streak math throws and the app cannot open again
  const day = (v) => v == null || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v));
  for (const x of [...(d.workouts ?? []), ...(d.bodyweight ?? [])]) if (!day(x.dateKey)) return false;
  // v1.51.2 (security audit): a crew seat must look like ours, and ids must not be names every object already has
  if (d.crew != null && (typeof d.crew !== 'object' || Array.isArray(d.crew) || typeof d.crew.token !== 'string' || d.crew.token.length < 32 || d.crew.token.length > 256)) return false;
  for (const x of d.custom ?? []) if (RESERVED_IDS.has(x.id)) return false;
  // Security nightly 2026-12-13 (OUR DESIGN): a custom exercise has the shape the app makes, so it cannot take a library id or crash a screen
  for (const x of d.custom ?? []) if (!customOk(x)) return false;
  return true;
}

/** Returns { ok: true, backup } or { ok: false, error } with error one of: json, format, newer, checksum, shape. */
export function validateBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch { return { ok: false, error: 'json' }; }
  if (!b || typeof b !== 'object' || b.format !== BACKUP_FORMAT || !b.data || typeof b.data !== 'object') return { ok: false, error: 'format' };
  if (!Number.isInteger(b.schemaVersion) || b.schemaVersion < 1) return { ok: false, error: 'format' };
  if (b.schemaVersion > BACKUP_VERSION) return { ok: false, error: 'newer' };
  if (b.checksum !== checksum(JSON.stringify(b.data))) return { ok: false, error: 'checksum' };
  const d = stripCoercers(b.data); // nightly 2026-12-25: checked and applied without keys that make + throw
  if (!validData(d)) return { ok: false, error: 'shape' };
  return { ok: true, backup: { ...b, data: { ...EMPTY_DATA, ...d, blobs: d.blobs ?? {}, settings: d.settings ?? {}, renames: d.renames ?? {}, requests: d.requests ?? [], bases: d.bases ?? {}, notes: cleanNotes(d.notes) } } };
}

export function summarize(data) {
  const d = { ...EMPTY_DATA, ...data };
  return { workouts: d.workouts.length, sets: d.workouts.reduce((n, w) => n + (w.stats?.workingSets ?? 0), 0), routines: d.routines.length, plans: d.plans.length, custom: d.custom.length, bodyweight: d.bodyweight.length };
}

// An id that comes twice in the incoming list is added once (security nightly 2026-12-12)
const union = (cur, inc, key) => { const seen = new Set(cur.map(key)); return [...cur, ...inc.filter((x) => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; })]; };

/**
 * Merge keeps everything you already have and adds what is missing (matched by id).
 * Profile, game progress and settings stay as they are on this phone, except achievements (union) and the
 * best rank reached (max). If this phone has no workouts yet, the backup's profile and game are taken as they are.
 */
/** Security nightly 2026-12-22 (OUR DESIGN): validData refuses more than 2000 keys in blobs / renames / bases, so two valid copies must never
 * merge into one it refuses. This phone's keys come first and win; the other copy's keys fill what is left up to the limit. */
export const MAP_KEYS_MAX = 2000;
export function capKeys(mine, other) {
  const out = {};
  let n = 0;
  for (const src of [mine, other]) {
    if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
    for (const k of Object.keys(src)) {
      if (k === '__proto__' || Object.hasOwn(out, k)) continue;
      if (n >= MAP_KEYS_MAX) return out;
      out[k] = src[k]; n++;
    }
  }
  return out;
}
export function mergeData(cur, inc) {
  const c = { ...EMPTY_DATA, ...cur };
  const i = { ...EMPTY_DATA, ...inc };
  const fresh = c.workouts.length === 0;
  // This phone's own deletions go last, so they are the ones kept when the list is cut to its size
  const gone = [...new Set([...(i.deleted?.workouts ?? []), ...(c.deleted?.workouts ?? [])])].slice(-DELETED_KEEP);
  const goneSet = new Set(gone);
  const out = {
    ...c,
    workouts: union(c.workouts, i.workouts, (w) => w.id).filter((w) => !goneSet.has(w?.id)),
    deleted: { workouts: gone },
    bodyweight: union(c.bodyweight, i.bodyweight, (e) => e.dateKeyTime),
    routines: union(c.routines, i.routines, (x) => x.id),
    folders: union(c.folders, i.folders, (x) => x.id),
    plans: union(c.plans, i.plans, (x) => x.id),
    custom: union(c.custom, i.custom, (x) => x.id),
    blobs: capKeys(c.blobs, i.blobs),
    renames: capKeys(c.renames, i.renames),
    bases: capKeys(c.bases, i.bases),
    notes: cleanNotes({ ...i.notes, ...c.notes }), // the note on this phone wins
    requests: union(c.requests, i.requests, (x) => x.id),
    model: c.model ?? i.model ?? null, // the one on this phone wins
    crew: c.crew ?? i.crew ?? null, // the crew spot on this phone wins
    schedule: Object.keys(c.schedule?.days ?? {}).length ? c.schedule : (i.schedule ?? c.schedule ?? null),
  };
  // Goals per exercise (Elia 31.12): the latest change wins; a copy without any keeps the key away, so nothing changes for those who have none
  if (c.goals !== undefined || i.goals !== undefined) out.goals = mergeGoals(c.goals, i.goals);
  if (fresh || !c.profile) out.profile = i.profile ?? c.profile;
  if (fresh || !c.game) out.game = i.game ?? c.game;
  else if (i.game) {
    out.game = { ...c.game, achievements: { unlocked: { ...cleanUnlocked(i.game.achievements?.unlocked), ...cleanUnlocked(c.game.achievements?.unlocked) } }, maxRankIndex: Math.max(c.game.maxRankIndex ?? -1, i.game.maxRankIndex ?? -1) };
    // Two phones (OUR DESIGN, 2026-12-11): xp and drachmas are running totals, so the rewards of a workout that only the other
    // phone has were lost. Add the rewards stored on each such workout once: never for a workout this phone already has, never
    // for one deleted on either phone, and not past the daily limit of rewarded workouts. An achievement already unlocked here
    // is not paid again. Quests claimed on either phone stay claimed.
    const here = new Set(c.workouts.map((w) => w?.id));
    const mine = cleanUnlocked(c.game.achievements?.unlocked);
    const perDay = {};
    for (const w of c.workouts) if (w?.rewards?.rewarded && !goneSet.has(w.id)) perDay[w.dateKey] = (perDay[w.dateKey] ?? 0) + 1;
    // Security nightly 2026-12-12 (OUR DESIGN): only the BASE rewards of the other phone's workout are added, never more than the
    // workout itself is worth. An XP Shake or Drachma Boost that was active on both phones was already used here, so its bonus is not
    // paid a second time, and a streak milestone is paid only if this phone has not paid it.
    const fin = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
    const streakHere = Number.isFinite(c.game.streak?.current) ? c.game.streak.current : 0;
    const paid = new Set(Array.isArray(c.game.streak?.milestonesPaid) ? c.game.streak.milestonesPaid : []);
    const newPaid = [];
    const seen = new Set();
    const achPaid = new Set();
    let xp = 0, dr = 0;
    for (const w of i.workouts) {
      const r = w?.rewards;
      if (!r?.rewarded || here.has(w.id) || seen.has(w.id) || goneSet.has(w.id) || (perDay[w.dateKey] ?? 0) >= MAX_REWARDED_PER_DAY) continue;
      seen.add(w.id);
      perDay[w.dateKey] = (perDay[w.dateKey] ?? 0) + 1;
      let worth;
      try { worth = workoutRewards(w); } catch { worth = { xp: 0, drachmas: 0 }; }
      const ms = Array.isArray(r.milestones) ? r.milestones : [];
      const xpBase = Number.isFinite(r.xpBase) ? r.xpBase : fin(r.xp) / (r.shake ? XP_SHAKE_MULTIPLIER : 1);
      const drBase = Number.isFinite(r.drachmasBase) ? r.drachmasBase : Math.max(0, fin(r.drachmas) - ms.reduce((n, m) => n + fin(m?.drachmas), 0)) / (r.boost ? 2 : 1);
      xp += Math.min(fin(xpBase), worth.xp);
      dr += Math.min(fin(drBase), worth.drachmas);
      // (gamification 12.12) only a milestone this phone's own streak has reached: one it has not reached yet is paid here later
      for (const m of ms) if (Number.isFinite(m?.days) && !paid.has(m.days) && m.days <= streakHere) { paid.add(m.days); newPaid.push(m.days); dr += Math.min(fin(m.drachmas), MILESTONES[m.days] ?? 0); }
      // (2026-12-14) achievement drachmas only for named achievements not unlocked here or already paid in this merge,
      // and never more than the biggest achievement reward for each one
      const ach = Array.isArray(r.achievements) ? r.achievements.filter((id) => typeof id === 'string') : [];
      if (ach.length && !ach.some((id) => mine[id] || achPaid.has(id))) { ach.forEach((id) => achPaid.add(id)); dr += Math.min(fin(r.achievementDrachmas), ACHIEVEMENT_REWARD_MAX * ach.length); }
    }
    if (xp || dr) out.game = { ...out.game, xp: (Number.isFinite(c.game.xp) ? c.game.xp : 0) + xp, drachmas: (Number.isFinite(c.game.drachmas) ? c.game.drachmas : 0) + dr };
    if (newPaid.length && c.game.streak) out.game.streak = { ...c.game.streak, milestonesPaid: [...paid] };
    out.game.quests = { ...(c.game.quests ?? {}), claimed: { ...(i.game.quests?.claimed ?? {}), ...(c.game.quests?.claimed ?? {}) } };
  }
  return out;
}

export function daysSince(ms, now) { return ms == null ? null : Math.max(0, Math.floor((now - ms) / DAY)); }

/** True when there is something worth saving and the last backup (or the first workout) is 4+ weeks old. */
export function exportDue({ lastExportAt, workouts, snoozedUntil = null, now }) {
  if (!workouts.length) return false;
  if (snoozedUntil != null && now < snoozedUntil) return false;
  const ref = lastExportAt ?? Math.min(...workouts.map((w) => w.startedMs));
  return now - ref >= EXPORT_REMINDER_DAYS * DAY;
}
