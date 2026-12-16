// Weekly sets per muscle for the muscle map (OUR DESIGN, improvements thread 16.12). An ESTIMATE, not a target. Pure.
// A set where the muscle is a main mover counts 1, a set where it only helps counts 0.5 (the same split the recovery map
// uses, and the one the research behind the colours counted). Warm-up sets and sets not marked done never count.
import { expandIds } from './muscles.mjs';
import { wodSets } from './wods.mjs';
import { weekKeys } from './calendar.mjs';
import { addDays } from './streak.mjs';
import { dateKey } from './workout.mjs';

/** Grey under LOW; a medium shade from LOW; a bright shade from HIGH. Shown as an estimate, never as a goal. */
export const SETS_LOW = 4;
export const SETS_HIGH = 10;
/** Map colours: grey, medium blue, bright blue (not the red-to-green of the recovery map, so the two never get mixed up). */
export const SETS_COLORS = Object.freeze({ none: '#2a2f4a', low: '#4b5275', mid: '#3d7bd8', high: '#6fe0ff' });

/** Date keys of the days to count. range 'last7' = today and the 6 days before; 'week' = the calendar week of today. */
export function rangeKeys(todayKey, range = 'last7', firstDay = 0) {
  if (range === 'week') return weekKeys(todayKey, firstDay);
  return Array.from({ length: 7 }, (_, i) => addDays(todayKey, i - 6));
}

/** muscle polygon id -> sets (half sets allowed), over the posted workouts of the given date keys. */
export function weeklySetsByMuscle(workouts, byId, keys, muscleIds, wodById = {}) {
  const days = new Set(keys);
  const out = {};
  for (const id of muscleIds) out[id] = 0;
  const add = (ex, n) => {
    const primary = expandIds(ex.primaryMuscles ?? []);
    const p = new Set(primary);
    for (const m of primary) if (m in out) out[m] += n;
    for (const m of expandIds(ex.secondaryMuscles ?? [])) if (!p.has(m) && m in out) out[m] += 0.5 * n;
  };
  for (const w of workouts ?? []) {
    if (!w) continue;
    if (!days.has(w.dateKey ?? dateKey(w.startedMs))) continue;
    for (const e of w.entries ?? []) {
      const ex = byId[e.exerciseId];
      if (!ex) continue;
      for (const s of e.sets ?? []) if (s?.done && s.type !== 'warmup') add(ex, 1);
    }
    if (w.wod && !(w.entries?.length)) {
      for (const x of wodSets(wodById[w.wod?.id], w.wod?.score)) if (byId[x.exerciseId]) add(byId[x.exerciseId], x.sets);
    }
  }
  return out;
}

/** 'none' | 'low' | 'mid' | 'high' for a set count. */
export const setsLevel = (n) => (!(n > 0) ? 'none' : n < SETS_LOW ? 'low' : n < SETS_HIGH ? 'mid' : 'high');
export const setsColor = (n) => SETS_COLORS[setsLevel(n)];
export const formatSets = (n) => String(Math.round(n * 2) / 2);
