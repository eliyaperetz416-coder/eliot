// Year in numbers and this year's best (OUR DESIGN, Elia 21.12): the whole year of training at a glance, and the best of the year
// next to the best of all time. Pure. Only what the saved workouts already hold is read, so nothing here changes ranks, points or drachmas.
import { dateKey } from './workout.mjs';
import { e1rmSeries } from './charts.mjs';

const dayOf = (w) => w.dateKey ?? dateKey(w.startedMs);
const MAX_KG = 1000; // a set above this is a typo or a changed file: never shown as "your heaviest"

/** The workouts of one calendar year (by the day they were saved on). */
export const inYear = (workouts, year) => workouts.filter((w) => typeof dayOf(w) === 'string' && dayOf(w).startsWith(`${year}-`));

/**
 * The year in numbers.
 * -> { year, current: {workouts, days, sets, volume, prs, minutes}, months: 12 booleans (a month with a workout), top: {id, sets}|null,
 *      heaviest: {id, weight, reps}|null, empty }
 */
export function yearRecap(workouts, year, byId = {}) {
  const list = inYear(workouts, year);
  const days = new Set(list.map(dayOf));
  const months = Array.from({ length: 12 }, () => false);
  for (const w of list) { const m = Number(dayOf(w).slice(5, 7)); if (m >= 1 && m <= 12) months[m - 1] = true; }
  const perEx = new Map();
  let heaviest = null;
  for (const w of list) for (const e of w.entries ?? []) {
    const ex = byId[e.exerciseId];
    for (const s of e.sets ?? []) {
      if (!s.done || s.type === 'warmup') continue;
      perEx.set(e.exerciseId, (perEx.get(e.exerciseId) ?? 0) + 1);
      const kg = Number(s.weight), reps = Number(s.reps);
      if (ex && ex.type !== 'time' && ex.type !== 'cardio' && kg > 0 && kg <= MAX_KG && reps > 0 && (!heaviest || kg > heaviest.weight || (kg === heaviest.weight && reps > heaviest.reps))) heaviest = { id: e.exerciseId, weight: kg, reps };
    }
  }
  let top = null;
  for (const [id, sets] of perEx) if (byId[id] && (!top || sets > top.sets)) top = { id, sets };
  // Security nightly 2026-12-22 (OUR DESIGN): each stat is clamped (0..1e9) so a bad stats value never shows Infinity in the recap
  const STAT_MAX = 1e9;
  const sum = (f) => Math.min(STAT_MAX, list.reduce((n, w) => { const v = Number(f(w)); return n + (Number.isFinite(v) ? Math.min(STAT_MAX, Math.max(0, v)) : 0); }, 0));
  return {
    year, empty: list.length === 0, months, top, heaviest,
    current: { workouts: list.length, days: days.size, sets: sum((w) => w.stats?.workingSets), volume: sum((w) => w.stats?.volume), prs: sum((w) => w.stats?.prs), minutes: Math.round(sum((w) => w.stats?.durationSec) / 60) },
  };
}

/** The best number (the same one the exercise page shows as "best") reached in `year`, or null when the exercise was not trained then. */
export function yearBest(workouts, exerciseId, year, byId) {
  const series = e1rmSeries(inYear(workouts, year), exerciseId, byId);
  return series.length ? Math.max(...series.map((p) => p.v)) : null;
}

/**
 * The year whose summary is on show on this day, or null. OUR DESIGN (Elia 21.12, like Spotify's yearly recap): it jumps in by itself for ONE week,
 * from 31 December to 6 January (7 days), and then it is gone until next year. In the first days of January it is the year that just ended.
 */
export const YEAR_STORY_FROM = '12-31', YEAR_STORY_TO = '01-06';
export function yearStoryWindow(todayKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(todayKey))) return null;
  const y = Number(todayKey.slice(0, 4)), md = todayKey.slice(5);
  if (md === YEAR_STORY_FROM) return y;
  if (md >= '01-01' && md <= YEAR_STORY_TO) return y - 1;
  return null;
}
