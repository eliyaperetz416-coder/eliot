// Monthly recap (OUR DESIGN, Elia 27.12 and 1.1): the month that ended, in numbers, set against the month before. It takes the
// place of the weekly recap. Pure. It only reads saved workouts, so it never changes ranks, points or drachmas.
import { dateKey } from './workout.mjs';
import { RANK_GROUPS, overallRating } from './ranks.mjs';
import { bestsFrom, ratingsOf } from './post.mjs';
import { rankBonus } from './bonus.mjs';

/** On the 1st it pops up; it stays reachable up to this day of the month, then it is gone until the next month. */
export const RECAP_LAST_DAY = 3;
const pad = (n) => String(n).padStart(2, '0');
const dayOf = (w) => w.dateKey ?? dateKey(w.startedMs);
const shift = (month, by) => { const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + by, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
export const previousMonth = (month) => shift(month, -1);
export const daysInMonth = (month) => new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();

/** The month ('YYYY-MM') whose recap is on show today, or null outside days 1 to 3. */
export function recapWindow(todayKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(todayKey))) return null;
  return Number(todayKey.slice(8)) <= RECAP_LAST_DAY ? previousMonth(todayKey.slice(0, 7)) : null;
}

const inMonth = (workouts, month) => workouts.filter((w) => dayOf(w).slice(0, 7) === month);
function sum(list) {
  return {
    workouts: list.length,
    days: new Set(list.map(dayOf)).size,
    sets: list.reduce((n, w) => n + (w.stats?.workingSets ?? 0), 0),
    volume: list.reduce((n, w) => n + (w.stats?.volume ?? 0), 0),
    prs: list.reduce((n, w) => n + (w.stats?.prs ?? 0), 0),
    minutes: Math.round(list.reduce((n, w) => n + (w.stats?.durationSec ?? 0), 0) / 60),
  };
}

const sane = (v) => { const n = Number(v); return n > 0 && n <= 1000 ? n : 0; };
const working = function* (list) { for (const w of list) for (const e of w.entries ?? []) for (const s of e.sets ?? []) if (s.done && s.type !== 'warmup') yield [e, s]; };

/** The month's biggest lift: an all-time record first, then the highest rating, then the heaviest. */
function topLift(list, byId) {
  let best = null, score = null;
  for (const [e, s] of working(list)) {
    const ex = byId[e.exerciseId];
    if (!ex || ex.type === 'cardio') continue;
    const weight = ex.type === 'time' ? 0 : sane(s.weight), reps = sane(s.reps);
    if (!reps) continue;
    const next = [s.prAllTime ? 1 : 0, s.rating > 0 ? s.rating : 0, weight, reps];
    const i = score ? next.findIndex((v, k) => v !== score[k]) : 0;
    if (!score || (i >= 0 && next[i] > score[i])) { score = next; best = { exerciseId: e.exerciseId, weight, reps, isRecord: !!s.prAllTime }; }
  }
  return best;
}

/** The muscle group with the most working sets. */
function topMuscle(list, byId) {
  const sets = {};
  for (const [e] of working(list)) {
    const g = byId[e.exerciseId]?.muscleGroup;
    if (g && g !== 'other' && RANK_GROUPS.includes(g)) sets[g] = (sets[g] ?? 0) + 1;
  }
  let top = null;
  for (const g of RANK_GROUPS) if (sets[g] && (!top || sets[g] > top.sets)) top = { group: g, sets: sets[g] };
  return top;
}

/** The overall rank as it stood when `month` began: only the workouts before it, and the bonus as of that moment. */
export function rankAtStartOf(workouts, month, byId) {
  const before = workouts.filter((w) => dayOf(w).slice(0, 7) < month);
  const ratings = ratingsOf(bestsFrom(before));
  const now = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1).getTime();
  return overallRating(ratings, byId, rankBonus({ workouts: before, byId, ratings, now }).total);
}

/**
 * -> { month, trained: one boolean per day, current, previous, hasPrevious, empty, record, muscle }
 */
export function monthRecap(workouts, month, byId = {}) {
  const list = inMonth(workouts, month);
  const before = inMonth(workouts, previousMonth(month));
  const trainedDays = new Set(list.map(dayOf));
  return {
    month,
    trained: Array.from({ length: daysInMonth(month) }, (_, i) => trainedDays.has(`${month}-${pad(i + 1)}`)),
    current: sum(list), previous: sum(before), empty: list.length === 0, hasPrevious: before.length > 0,
    record: topLift(list, byId), muscle: topMuscle(list, byId),
  };
}
export const nextMonth = (month) => shift(month, 1);
