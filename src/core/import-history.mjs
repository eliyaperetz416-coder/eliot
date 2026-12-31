// Import a workout history from a Strong or Hevy CSV file (OUR DESIGN, improvements doc item 7). Pure: text in, workouts out.
// The file is untrusted text. It is only read as data: sizes are capped, numbers are checked, names are only used to find an exercise in
// our library (never shown without cleaning, never run). A name that finds no exercise is skipped and listed, never guessed.
import { normalize } from './search.mjs';
import { MAX_TOTAL_SETS } from './backup.mjs';
import { dateKey, saneSetValue, SCHEMA_VERSION } from './workout.mjs';
import { afterEdit } from './post.mjs';
import { packData, unreadableCopy, byteLength, MAX_SYNC_BYTES } from './sync.mjs';

export const MAX_BYTES = 8_000_000;
export const MAX_ROWS = 200_000;
const MAX_CELL = 2000; // security 17.12: one cell never needs more
export const MAX_SETS_PER_WORKOUT = 100; // security 17.12: one workout with 100,000 sets froze the app (recalc is slower than linear)
export const MAX_EXERCISE_NAMES = 600;
export const MAX_TOTAL_ENTRIES = 50_000; // nightly 2026-12-20: imported history never holds more exercise entries than a saved copy may
export const MAX_WORKOUTS = 1500; // the newest ones are kept: the account copy has a size limit
export const LB_TO_KG = 0.45359237;
const MIN_YEAR = 2000;

/** CSV text -> rows of cells. Handles quotes, doubled quotes, line breaks inside quotes, a BOM, and , ; or tab as the separator. */
export function parseCsv(text) {
  let s = String(text ?? '');
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  const first = s.slice(0, Math.max(0, s.search(/\r|\n|$/)));
  const count = (c) => (first.match(new RegExp(c === '\t' ? '\t' : `\\${c}`, 'g')) ?? []).length;
  const sep = [',', ';', '\t'].map((c) => [c, count(c)]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { if (cell.length < MAX_CELL) cell += '"'; i++; } else q = false; } else if (cell.length < MAX_CELL) cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
      if (rows.length > MAX_ROWS) return rows;
    } else if (cell.length < MAX_CELL) cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
/** "2024-03-05 18:30:12" (Strong) or "5 Mar 2024, 18:30" (Hevy), as this phone's local time -> ms, or null. */
export function parseWhen(v, now = Date.now()) {
  const s = String(v ?? '').trim();
  let y, mo, d, h = 0, mi = 0, se = 0, m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/))) { y = +m[1]; mo = +m[2] - 1; d = +m[3]; h = +(m[4] ?? 0); mi = +(m[5] ?? 0); se = +(m[6] ?? 0); }
  else if ((m = s.match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4}),? (\d{1,2}):(\d{2})/))) { y = +m[3]; mo = MONTHS[m[2].toLowerCase()]; d = +m[1]; h = +m[4]; mi = +m[5]; }
  else return null;
  if (!(mo >= 0 && mo <= 11) || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59 || y < MIN_YEAR) return null;
  const ms = new Date(y, mo, d, h, mi, se).getTime();
  return Number.isFinite(ms) && ms <= now + 86400000 && new Date(ms).getDate() === d ? ms : null;
}

/** "1h 5m", "45m", "1h", "3600" -> seconds, or 0. */
export function parseDuration(v) {
  const s = String(v ?? '').replace(/\s+/g, '').slice(0, 40).toLowerCase(); // security 17.12: whitespace-heavy cells made the old regex backtrack for minutes
  let m;
  if ((m = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/)) && s) return (+(m[1] ?? 0)) * 3600 + (+(m[2] ?? 0)) * 60 + (+(m[3] ?? 0));
  return /^\d+$/.test(s) ? Number(s) : 0;
}

const norm = (h) => normalize(h).replace(/ /g, '');
/** Which app wrote the file and where its columns are. null when it is neither. */
export function detectFormat(header) {
  const names = header.map(norm);
  const at = (...res) => names.findIndex((n) => res.some((r) => r.test(n)));
  const cols = {
    date: at(/^date$/, /^starttime$/), name: at(/^workoutname$/, /^title$/), duration: at(/^duration$/), end: at(/^endtime$/),
    exercise: at(/^exercisename$/, /^exercisetitle$/), setNo: at(/^setorder$/, /^setindex$/), type: at(/^settype$/),
    weight: at(/^weight/), reps: at(/^reps$/), seconds: at(/^seconds$/, /^durationseconds$/), distance: at(/^distance/),
  };
  if (cols.date < 0 || cols.exercise < 0 || cols.reps < 0) return null;
  const w = header[cols.weight] ?? '';
  const unit = /lb/i.test(w) ? 'lb' : /kg/i.test(w) ? 'kg' : null; // Hevy says it in the column name, Strong does not
  return { source: cols.type >= 0 || cols.end >= 0 ? 'hevy' : 'strong', cols, unit };
}

const clean = (s, max) => [...String(s ?? '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[\u0000-\u001f\u007f​-‏‪-‮⁠-⁤⁦-⁩﻿]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('');

/**
 * CSV text -> { source, unit, groups: [{ key, name, startMs, endMs, sets: [{ exercise, weight, reps, seconds, warmup }] }], rows, badRows } or { error }.
 * error: 'size' | 'format'. `unit` is what the header says ('kg' | 'lb' | null: ask the person).
 */
export function readHistory(text, now = Date.now()) {
  if (typeof text !== 'string' || text.length > MAX_BYTES) return { error: 'size' };
  const rows = parseCsv(text);
  if (rows.length < 2) return { error: 'format' };
  const fmt = detectFormat(rows[0]);
  if (!fmt) return { error: 'format' };
  const c = fmt.cols;
  const groups = new Map(), names = new Set();
  let bad = 0;
  for (const r of rows.slice(1)) {
    const startMs = parseWhen(r[c.date], now);
    const exercise = clean(r[c.exercise], 120);
    if (startMs == null || !exercise) { bad++; continue; }
    const type = c.type >= 0 ? String(r[c.type] ?? '').toLowerCase() : '';
    const num = (i) => (i >= 0 && String(r[i] ?? '').trim() !== '' ? Number(String(r[i]).replace(',', '.')) : null);
    const weight = num(c.weight), reps = num(c.reps), seconds = num(c.seconds);
    const key = `${fmt.source}|${startMs}|${clean(c.name >= 0 ? r[c.name] : '', 60)}`;
    let g = groups.get(key);
    if (!g) {
      let endMs = null;
      if (c.end >= 0) endMs = parseWhen(r[c.end], now);
      if (endMs == null && c.duration >= 0) { const sec = parseDuration(r[c.duration]); if (sec > 0 && sec < 86400) endMs = startMs + sec * 1000; }
      if (endMs == null || endMs <= startMs || endMs - startMs > 86400000) endMs = startMs + 3600000;
      g = { key, name: clean(c.name >= 0 ? r[c.name] : '', 60), startMs, endMs, sets: [] };
      groups.set(key, g);
    }
    if (g.sets.length >= MAX_SETS_PER_WORKOUT) { bad++; continue; } // more sets than any real workout: the rest is left out
    if (!names.has(exercise)) { if (names.size >= MAX_EXERCISE_NAMES) { bad++; continue; } names.add(exercise); }
    g.sets.push({ exercise, weight, reps, seconds, warmup: /warm/.test(type) });
  }
  return { source: fmt.source, unit: fmt.unit, groups: [...groups.values()], rows: rows.length - 1, badRows: bad };
}

/* ---------- finding the exercise in our library ---------- */
const EQUIP = { barbell: ['barbell', 'ez-bar'], 'ez bar': ['ez-bar', 'barbell'], dumbbell: ['dumbbell'], machine: ['machine'], cable: ['cable'], 'smith machine': ['machine'], bodyweight: ['bodyweight', 'other'], 'weighted bodyweight': ['bodyweight', 'other'], 'assisted bodyweight': ['machine', 'bodyweight', 'other'], assisted: ['machine'] };
const STOP = new Set(['the', 'a', 'of', 'with', 'on']);
const stem = (w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const toks = (s) => normalize(s).split(' ').filter((w) => w && !STOP.has(w)).map(stem);
// the names that both apps use for the lifts people do most; ids are our library's
const ALIAS = {
  'bench press barbell': 'barbell-bench-press-medium-grip', 'incline bench press barbell': 'barbell-incline-bench-press-medium-grip',
  'squat barbell': 'barbell-squat', 'back squat barbell': 'barbell-squat', 'front squat barbell': 'front-barbell-squat', 'deadlift barbell': 'barbell-deadlift',
  'romanian deadlift barbell': 'romanian-deadlift', 'sumo deadlift barbell': 'sumo-deadlift', 'overhead press barbell': 'barbell-shoulder-press', 'overhead press dumbbell': 'dumbbell-shoulder-press',
  'shoulder press dumbbell': 'dumbbell-shoulder-press', 'bent over row barbell': 'bent-over-barbell-row', 'lat pulldown cable': 'wide-grip-lat-pulldown', 'lat pulldown': 'wide-grip-lat-pulldown',
  'pull up': 'pullups', 'pull up weighted': 'pullups', 'chin up': 'chin-up', 'bicep curl barbell': 'barbell-curl', 'bicep curl dumbbell': 'dumbbell-bicep-curl',
  'triceps pushdown cable': 'triceps-pushdown', 'triceps pushdown': 'triceps-pushdown', 'hip thrust barbell': 'barbell-hip-thrust', 'lateral raise dumbbell': 'side-lateral-raise',
  'shrug barbell': 'barbell-shrug', 'shrug dumbbell': 'dumbbell-shrug', 'face pull cable': 'face-pull', 'face pull': 'face-pull', 'bench press dumbbell': 'dumbbell-bench-press',
  'chest dip': 'dips-chest-version', 'triceps dip': 'dips-triceps-version', 'push up': 'pushups', 'lunge dumbbell': 'dumbbell-lunges', 'lunge barbell': 'barbell-lunge',
  'calf raise standing machine': 'standing-calf-raises', 'seated calf raise machine': 'seated-calf-raise', 'bench press smith machine': 'smith-machine-bench-press',
};
const aliasKey = (name) => normalize(name);

/** { id, via: 'alias' | 'name' } or null. `library` is the list of exercises (id, nameEn, equipment, ranked). */
export function matchExercise(name, library, byId = Object.fromEntries(library.map((e) => [e.id, e]))) {
  const raw = clean(name, 120);
  const a = ALIAS[aliasKey(raw)];
  if (a && byId[a]) return { id: a, via: 'alias' };
  const m = raw.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  const base = toks(m ? m[1] : raw), hint = m ? normalize(m[2]) : '';
  if (!base.length) return null;
  const aliasBase = ALIAS[normalize(`${m ? m[1] : raw} ${hint}`)];
  if (aliasBase && byId[aliasBase]) return { id: aliasBase, via: 'alias' };
  const allowed = hint ? EQUIP[hint] : null;
  if (hint && !allowed) return null; // kettlebell, band, plate, ...: we have no such exercise
  let best = null;
  for (const e of library) {
    if (allowed && !allowed.includes(e.equipment)) continue;
    const t = toks(e.nameEn ?? '');
    if (!base.every((w) => t.includes(w))) continue;
    const extra = t.length - base.length;
    const score = extra * 10 + (e.ranked ? 0 : 5) + (allowed && allowed[0] === e.equipment ? 0 : 1);
    if (!best || score < best.score) best = { score, id: e.id };
  }
  return best && best.score < 40 ? { id: best.id, via: 'name' } : null;
}

/** Match every distinct name once. -> Map(name -> { id, via } | null) */
export function matchAll(names, library) {
  const byId = Object.fromEntries(library.map((e) => [e.id, e]));
  return new Map([...new Set(names)].map((n) => [n, matchExercise(n, library, byId)]));
}

const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };

/**
 * Groups + matches -> new workouts in the shape the app saves (ranks, PRs and stats are worked out afterwards by the app, in time order).
 * unit: 'kg' | 'lb' (what the file's weights are). bodyweightAt(ms) -> kg. skipIds: ids that already exist or were deleted.
 * max: how many workouts may be added (the newest ones are kept). maxSets: how many sets may be added (security nightly 2026-12-18, OUR DESIGN: with the sets already in the account the copy stays under the 60,000-set cap of validData; the newest workouts are kept, the rest is counted in `cut`).
 * -> { workouts, sets, skippedSets, unmatched: [{ name, sets }], first, last, cut }
 */
export function buildWorkouts(groups, matches, byId, { unit = 'kg', bodyweightAt = () => 0, skipIds = new Set(), sex, now = Date.now(), max = MAX_WORKOUTS, maxSets = MAX_TOTAL_SETS, maxEntries = MAX_TOTAL_ENTRIES } = {}) {
  const mult = unit === 'lb' ? LB_TO_KG : 1;
  const unmatched = new Map();
  let sets = 0, skippedSets = 0;
  const out = [];
  for (const g of [...groups].sort((a, b) => a.startMs - b.startMs)) {
    const id = `imp-${fnv(g.key)}`;
    if (skipIds.has(id)) continue;
    const entries = [];
    for (const s of g.sets) {
      const m = matches.get(s.exercise);
      const ex = m ? byId[m.id] : null;
      if (!ex) { unmatched.set(s.exercise, (unmatched.get(s.exercise) ?? 0) + 1); skippedSets++; continue; }
      const timed = ex.type === 'time' || ex.type === 'cardio';
      let weight = 0, reps;
      if (timed) { reps = saneSetValue('reps', Number(s.seconds) > 0 ? Number(s.seconds) : Number(s.reps)); }
      else {
        weight = s.weight == null ? 0 : saneSetValue('weight', Math.round(s.weight * mult * 100) / 100);
        reps = saneSetValue('reps', s.reps == null ? null : Math.round(s.reps));
      }
      if (weight == null || !(reps > 0)) { skippedSets++; continue; } // an empty or impossible set is left out
      let e = entries[entries.length - 1];
      if (!e || e.exerciseId !== ex.id) { e = { id: `${id}-${entries.length}`, exerciseId: ex.id, supersetGroup: null, restSec: 90, notes: '', sets: [] }; entries.push(e); }
      const idx = e.sets.length;
      e.sets.push({ idx, type: s.warmup ? 'warmup' : 'normal', weight: timed ? null : weight, reps, done: true, bwAtSet: bodyweightAt(g.startMs) || undefined, imported: true });
      sets++;
    }
    if (!entries.length) continue;
    out.push({
      id, schemaVersion: SCHEMA_VERSION, startedAt: new Date(g.startMs).toISOString(), startedMs: g.startMs, endedAt: new Date(g.endMs).toISOString(), endedMs: g.endMs,
      dateKey: dateKey(g.startMs), name: g.name, routineId: null, planDayId: null, notes: '', entries, timer: null, updatedMs: now, imported: true, ...(sex ? { sex } : {}),
    });
  }
  let from = out.length - Math.max(0, Math.min(max, MAX_WORKOUTS));
  from = Math.max(0, from);
  let room = Math.max(0, maxSets);
  for (let i = out.length - 1; i >= from; i--) { // newest first: stop adding once the sets would pass the cap
    const c = out[i].entries.reduce((m, e) => m + e.sets.length, 0);
    if (c > room) { from = i + 1; break; }
    room -= c;
  }
  const cut = Math.max(0, Math.min(out.length, from));
  let kept = out.slice(cut);
  // nightly 2026-12-20: the newest workouts are kept until the entries cap is reached too
  let total = 0, efrom = kept.length;
  while (efrom > 0 && total + kept[efrom - 1].entries.length <= Math.max(0, maxEntries)) total += kept[--efrom].entries.length;
  const cutEntries = efrom;
  kept = kept.slice(efrom);
  sets = kept.reduce((n, w) => n + w.entries.reduce((m, e) => m + e.sets.length, 0), 0);
  return { workouts: kept, sets, skippedSets, unmatched: [...unmatched].map(([name, n]) => ({ name, sets: n })).sort((a, b) => b.sets - a.sets), first: kept[0]?.startedMs ?? null, last: kept.at(-1)?.startedMs ?? null, cut: cut + cutEntries };
}

// Security nightly 2026-12-25 (OUR DESIGN): an import may only grow the account copy up to IMPORT_SHARE of each limit,
// so a file (someone else's, or a huge one) can never stop the backup for good, and there is still room for new workouts.
export const IMPORT_SHARE = 0.8;
/** `data` is the account copy as it is now (collectData). -> { workouts: the newest of `imported` that fit, dropped } */
export async function fitImport(data, imported, byId) {
  const all = afterEdit(structuredClone([...data.workouts, ...imported]), byId).workouts; // the copy as it will be saved
  const fresh = new Set(imported.map((w) => w.id));
  const newest = all.filter((w) => fresh.has(w.id)).reverse();
  const old = all.filter((w) => !fresh.has(w.id));
  const fits = async (n) => {
    const next = { ...data, workouts: [...old, ...newest.slice(0, n)] };
    const packed = await packData(next);
    return byteLength(JSON.stringify({ data: packed })) <= MAX_SYNC_BYTES * IMPORT_SHARE && !unreadableCopy(next, packed, IMPORT_SHARE);
  };
  let lo = newest.length;
  if (!(await fits(lo))) {
    lo = 0;
    for (let hi = newest.length - 1; lo < hi;) {
      const mid = Math.ceil((lo + hi) / 2);
      if (await fits(mid)) lo = mid; else hi = mid - 1;
    }
  }
  const keep = new Set(newest.slice(0, lo).map((w) => w.id));
  return { workouts: imported.filter((w) => keep.has(w.id)), dropped: imported.length - keep.size };
}
