// Weekly recap (OUR DESIGN, Elia 15.12): one week of training in numbers, set against the week before. Pure.
// A week is Sunday-first in Hebrew and Monday-first in English (same as the calendar). Only what the workouts already store is
// counted (posted workouts' own stats), so the recap never changes ranks, points or drachmas.
import { weekKeys } from './calendar.mjs';
import { addDays } from './streak.mjs';
import { dateKey } from './workout.mjs';

const dayOf = (w) => w.dateKey ?? dateKey(w.startedMs);

/** Numbers of the 7 days in `keys` (date keys). */
function sum(workouts, keys) {
  const set = new Set(keys);
  const list = workouts.filter((w) => set.has(dayOf(w)));
  return {
    workouts: list.length,
    days: new Set(list.map(dayOf)).size,
    sets: list.reduce((n, w) => n + (w.stats?.workingSets ?? 0), 0),
    volume: list.reduce((n, w) => n + (w.stats?.volume ?? 0), 0),
    prs: list.reduce((n, w) => n + (w.stats?.prs ?? 0), 0),
    minutes: Math.round(list.reduce((n, w) => n + (w.stats?.durationSec ?? 0), 0) / 60),
  };
}

/**
 * The recap of the week that contains todayKey, `back` weeks ago (0 = this week, 1 = last week).
 * -> { keys: 7 date keys, trained: 7 booleans, current: {…numbers}, previous: {…numbers of the week before (only the days up to the same weekday while this week is still going)}, delta: {…current − previous}, empty, hasPrevious, samePoint }
 */
export function weekRecap(workouts, todayKey, { firstDay = 0, back = 0 } = {}) {
  const keys = weekKeys(addDays(todayKey, -7 * back), firstDay);
  // A week still going is set against the SAME POINT of the week before (Sunday to today against Sunday to the same weekday),
  // never against a whole finished week: that would show every number as "down" until the last day (Elia 15.12).
  const elapsed = back === 0 ? Math.max(1, keys.indexOf(todayKey) + 1) : 7;
  const prevKeys = weekKeys(addDays(keys[0], -7), firstDay).slice(0, elapsed);
  const current = sum(workouts, keys), previous = sum(workouts, prevKeys);
  const days = new Set(workouts.map(dayOf));
  const delta = {};
  for (const k of Object.keys(current)) delta[k] = current[k] - previous[k];
  return { keys, trained: keys.map((k) => days.has(k)), current, previous, delta, empty: current.workouts === 0, hasPrevious: previous.workouts > 0, samePoint: elapsed < 7 };
}
