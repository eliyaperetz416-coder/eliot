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

/* The extra numbers of the story (OUR DESIGN, Elia 31.12: "more numbers, more cinematic"). Read only, like the rest of this file. */
const WEEKDAY_MS = 86400000;
const noon = (key) => Date.parse(`${key}T12:00:00Z`);
const MAX_WORKOUT_MIN = 360; // a workout left open for a day is not "your longest"
/** 'morning' 05-11 · 'noon' 11-16 · 'evening' 16-21 · 'night' 21-05, by the phone's own clock. */
export const hourBand = (h) => (h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 16 ? 'noon' : h >= 16 && h < 21 ? 'evening' : 'night');
const biggest = (map) => [...map].reduce((a, b) => (!a || b[1] > a[1] ? b : a), null)?.[0] ?? null;

/**
 * -> { trained: Set of date keys, perMonth: 12 counts, bestMonth: 0-11|null, weekday: 0-6 (Sunday = 0)|null, band|null,
 *      reps, avgMinutes, longestMinutes, streakWeeks, muscles: [{group, sets}] up to 3, tops: [{id, sets}] up to 3,
 *      gain: {id, from, to, pct}|null (the lift whose estimated one-rep max grew most, at least 3 workouts and 5%) }
 */
export function yearStats(workouts, year, byId = {}) {
  const list = inYear(workouts, year).filter((w) => Number.isFinite(noon(dayOf(w)))).sort((a, b) => a.startedMs - b.startedMs);
  const trained = new Set(list.map(dayOf));
  const perMonth = Array.from({ length: 12 }, () => 0);
  const weekday = new Map(), bands = new Map(), muscles = new Map(), perEx = new Map(), series = new Map(), weeks = new Set();
  let reps = 0, minutes = 0, timedWorkouts = 0, longest = 0;
  for (const w of list) {
    const day = dayOf(w), m = Number(day.slice(5, 7));
    if (m >= 1 && m <= 12) perMonth[m - 1]++;
    const dow = new Date(noon(day)).getUTCDay();
    weekday.set(dow, (weekday.get(dow) ?? 0) + 1);
    weeks.add(Math.floor((noon(day) / WEEKDAY_MS + 4) / 7)); // Sunday-first week number
    const started = new Date(Number(w.startedMs));
    if (Number.isFinite(started.getTime()) && !w.imported) { const b = hourBand(started.getHours()); bands.set(b, (bands.get(b) ?? 0) + 1); }
    const min = Number(w.stats?.durationSec) / 60;
    if (min > 0 && min <= MAX_WORKOUT_MIN) { minutes += min; timedWorkouts++; if (min > longest) longest = min; }
    const best = new Map();
    for (const e of w.entries ?? []) {
      const ex = byId[e.exerciseId];
      if (!ex) continue;
      const timed = ex.type === 'time' || ex.type === 'cardio';
      for (const s of e.sets ?? []) {
        if (!s.done || s.type === 'warmup') continue;
        perEx.set(e.exerciseId, (perEx.get(e.exerciseId) ?? 0) + 1);
        muscles.set(ex.muscleGroup, (muscles.get(ex.muscleGroup) ?? 0) + 1);
        if (!timed && Number(s.reps) > 0) reps += Math.min(1000, Number(s.reps));
        const kg = Number(s.weight), rm = Number(ex.ranked ? s.oneRM : s.metric);
        if (ex.type === 'weight' && kg > 0 && kg <= MAX_KG && rm > 0 && rm <= MAX_KG * 2 && rm > (best.get(e.exerciseId) ?? 0)) best.set(e.exerciseId, rm);
      }
    }
    for (const [id, v] of best) { const a = series.get(id); if (a) a.push(v); else series.set(id, [v]); }
  }
  let streakWeeks = 0, run = 0, prev = null;
  for (const w of [...weeks].sort((a, b) => a - b)) { run = w === prev + 1 ? run + 1 : 1; prev = w; streakWeeks = Math.max(streakWeeks, run); }
  let gain = null;
  for (const [id, values] of series) {
    if (values.length < 3) continue;
    const from = values[0], to = Math.max(...values), pct = to / from - 1;
    if (pct >= 0.05 && pct <= 3 && (!gain || pct > gain.pct)) gain = { id, from, to, pct };
  }
  const top3 = (map) => [...map].sort((a, b) => b[1] - a[1]).slice(0, 3);
  return {
    trained, perMonth, bestMonth: list.length ? perMonth.indexOf(Math.max(...perMonth)) : null,
    weekday: biggest(weekday), band: biggest(bands), reps,
    avgMinutes: timedWorkouts ? Math.round(minutes / timedWorkouts) : 0, longestMinutes: Math.round(longest), streakWeeks,
    muscles: top3(muscles).map(([group, sets]) => ({ group, sets })), tops: top3(perEx).map(([id, sets]) => ({ id, sets })), gain,
  };
}

/** Every day of the year, in order, as date keys (the story's wall of days). */
export function daysOfYear(year) {
  const out = [];
  for (let ms = Date.UTC(year, 0, 1, 12); ms < Date.UTC(year + 1, 0, 1); ms += WEEKDAY_MS) out.push(new Date(ms).toISOString().slice(0, 10));
  return out;
}
