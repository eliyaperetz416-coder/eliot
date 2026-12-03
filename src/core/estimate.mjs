// How long a workout takes, and the workout as plain text for sharing. OUR DESIGN (Elia 03.12: "count the time people are on
// the machines and things like that"). Pure: no DOM, no storage.
//
// A workout = for each exercise: getting to it and setting it up (+ waiting when the gym is busy), its warm-up sets, its working
// sets (about 3 s a rep) and the rests between them. Then, once you have 3 or more finished workouts, the estimate is scaled by
// how long YOUR workouts really took compared to this same estimate (median, kept between x0.7 and x1.6).

export const BUSY_LEVELS = Object.freeze(['quiet', 'normal', 'busy']);
/** Extra waiting per exercise, seconds: shared kit (machines, cables, bars) waits the most, dumbbells half, bodyweight none. */
export const BUSY_WAIT = Object.freeze({ quiet: 0, normal: 60, busy: 180 });
export const SETUP_SEC = 90;        // walk to the next exercise, set the machine or load the bar
export const SEC_PER_REP = 3;
export const MIN_SET_SEC = 20;
export const WARMUP_SEC = 45 + 60;  // a warm-up set and a short rest after it
export const FACTOR_MIN = 0.7, FACTOR_MAX = 1.6, FACTOR_NEEDS = 3;

const SHARED_KIT = new Set(['machine', 'cable', 'barbell', 'ez-bar', 'other']);
const waitShare = (ex) => (!ex ? 0.5 : SHARED_KIT.has(ex.equipment) ? 1 : ex.equipment === 'dumbbell' ? 0.5 : 0);

/** One entry (a saved-workout / plan entry with `sets` as a number, or a live/posted entry with `sets` as an array) in a common shape. */
function shapeOf(e) {
  if (Array.isArray(e.sets)) {
    const working = e.sets.filter((s) => s?.type !== 'warmup');
    const reps = working.map((s) => Number(s.reps)).filter((r) => r > 0);
    const target = e.target ? (e.target.repsMin + e.target.repsMax) / 2 : null;
    return { sets: working.length, warmups: e.sets.length - working.length, reps: reps.length ? reps.reduce((a, b) => a + b, 0) / reps.length : target ?? 10, rest: e.restSec };
  }
  const sets = Math.max(0, Number(e.sets) || 0);
  const reps = e.repsMin && e.repsMax ? (e.repsMin + e.repsMax) / 2 : 10;
  return { sets, warmups: Array.isArray(e.warmups) ? e.warmups.length : 0, reps, rest: e.restSec };
}

/** Raw estimate in seconds, before your personal factor. */
export function estimateSeconds(entries, { byId = {}, busy = 'normal' } = {}) {
  const wait = BUSY_WAIT[busy] ?? BUSY_WAIT.normal;
  let total = 0;
  for (const e of entries ?? []) {
    const ex = byId[e.exerciseId];
    const s = shapeOf(e);
    if (!s.sets && !s.warmups) continue;
    const timed = ex && (ex.type === 'time' || ex.type === 'cardio'); // reps hold seconds there
    const setSec = timed ? Math.max(MIN_SET_SEC, s.reps) : Math.max(MIN_SET_SEC, s.reps * SEC_PER_REP);
    const rest = Number(e.restSec ?? s.rest) > 0 ? Number(e.restSec ?? s.rest) : 90;
    total += SETUP_SEC + wait * waitShare(ex) + s.warmups * WARMUP_SEC + s.sets * setSec + Math.max(0, s.sets - 1) * rest;
  }
  return Math.round(total);
}

/**
 * How long your workouts really take compared to the estimate: the median of actual / estimated over your last 8 finished
 * strength workouts (WODs and workouts under 10 minutes or over 4 hours are left out: a forgotten "finish" is not a long workout).
 * 1 until there are FACTOR_NEEDS of them.
 */
export function personalFactor(workouts, { byId = {}, busy = 'normal' } = {}) {
  const ratios = [];
  const list = [...(workouts ?? [])].filter((w) => w?.endedMs && !w.wod && w.entries?.length).sort((a, b) => b.endedMs - a.endedMs);
  for (const w of list) {
    const actual = (w.endedMs - w.startedMs) / 1000;
    if (actual < 600 || actual > 4 * 3600) continue;
    const est = estimateSeconds(w.entries, { byId, busy });
    if (est > 0) ratios.push(actual / est);
    if (ratios.length >= 8) break;
  }
  if (ratios.length < FACTOR_NEEDS) return 1;
  ratios.sort((a, b) => a - b);
  const mid = ratios.length / 2;
  const median = ratios.length % 2 ? ratios[Math.floor(mid)] : (ratios[mid - 1] + ratios[mid]) / 2;
  return Math.min(FACTOR_MAX, Math.max(FACTOR_MIN, Math.round(median * 100) / 100));
}

/** Minutes to show: estimate x factor, rounded to 5, never under 10. null for an empty workout. */
export function estimateMinutes(entries, { byId = {}, busy = 'normal', factor = 1 } = {}) {
  const sec = estimateSeconds(entries, { byId, busy });
  if (!sec) return null;
  return Math.max(10, Math.round((sec * factor) / 60 / 5) * 5);
}

/**
 * The workout as text for copying or sending: a title line, then one line per exercise ("Bench Press — 3 × 8-12 · 80 kg").
 * `name(ex)` gives the exercise name in the app's language; `kg` is the unit word. Warm-ups are left out.
 */
export function workoutText(title, entries, { byId = {}, name = (ex) => ex?.nameEn ?? '?', kg = 'kg', minutes = null, minutesWord = 'min', setsWord = 'sets' } = {}) {
  const lines = [];
  lines.push(minutes ? `${title} (~${minutes} ${minutesWord})` : title);
  (entries ?? []).forEach((e, i) => {
    const ex = byId[e.exerciseId];
    const s = shapeOf(e);
    if (!s.sets) return;
    let reps;
    if (Array.isArray(e.sets)) {
      const r = e.sets.filter((x) => x?.type !== 'warmup').map((x) => x.reps).filter((x) => x > 0);
      reps = e.target ? (e.target.repsMin === e.target.repsMax ? `${e.target.repsMin}` : `${e.target.repsMin}-${e.target.repsMax}`) : r.length ? (Math.min(...r) === Math.max(...r) ? `${r[0]}` : `${Math.min(...r)}-${Math.max(...r)}`) : null;
    } else reps = e.repsMin === e.repsMax ? `${e.repsMin}` : `${e.repsMin}-${e.repsMax}`;
    const weights = Array.isArray(e.sets) ? e.sets.filter((x) => x?.type !== 'warmup').map((x) => x.weight).filter((x) => x > 0) : e.weight > 0 ? [e.weight] : [];
    const timed = ex && (ex.type === 'time' || ex.type === 'cardio');
    const scheme = timed || !reps ? `${s.sets} ×` : `${s.sets} × ${reps}`;
    const w = !timed && weights.length ? ` · ${Math.max(...weights)} ${kg}` : '';
    lines.push(`${i + 1}. ${name(ex)} — ${scheme.replace(/ ×$/, ` ${setsWord}`)}${w}`);
  });
  return lines.join('\n');
}
