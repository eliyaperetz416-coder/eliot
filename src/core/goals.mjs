// A goal for one exercise ("bench 100 kg"): the number you want your best to reach. OUR DESIGN (Elia 21.12). Pure.
// The goal is compared with the same best number the exercise page already shows, so it never changes ranks, points or drachmas.
// Saved on the phone (IndexedDB kv key `goals`) and, with an account, in the account copy and the backup file (Elia 31.12).
// Each goal carries `at`, the time of its last change: between two phones the latest change wins (mergeGoals). A removed goal stays
// as { target: null, at } so that the other phone's older copy cannot bring it back.
import { e1rmSeries } from './charts.mjs';

export const GOAL_MAX = 5000; // kg, reps or seconds
export const GOALS_MAX = 300;
const ID = /^[\w.\-]{1,80}$/;

/** A typed goal as a number: more than 0, at most GOAL_MAX, one decimal. null when it is not usable. */
export function cleanTarget(v) {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').trim().replace(',', '.'));
  if (String(v ?? '').trim() === '' || !Number.isFinite(n) || n <= 0 || n > GOAL_MAX) return null;
  return Math.round(n * 10) / 10;
}

const timeOf = (v) => (Number.isFinite(v) && v > 0 && v <= 8.64e15 ? Math.floor(v) : 0);
const validId = (id) => ID.test(id) && id !== '__proto__';

/** Saved goals made safe: { exerciseId: { target, done?, at? } }; target null = removed. Bad ids and bad numbers are dropped,
 *  at most GOALS_MAX goals and GOALS_MAX removals (the newest removals are the ones kept). */
export function cleanGoals(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const live = [], gone = [];
  for (const [id, g] of Object.entries(raw)) {
    if (!validId(id) || !g || typeof g !== 'object') continue;
    const at = timeOf(g.at);
    if (g.target === null) { if (at) gone.push([id, { target: null, at }]); continue; }
    const target = cleanTarget(g.target);
    if (target == null || live.length >= GOALS_MAX) continue;
    live.push([id, { target, ...(g.done === true ? { done: true } : {}), ...(at ? { at } : {}) }]);
  }
  gone.sort((x, y) => y[1].at - x[1].at);
  return Object.fromEntries([...live, ...gone.slice(0, GOALS_MAX)]); // fromEntries never touches the prototype
}

const liveCount = (goals) => Object.values(goals).filter((g) => g.target != null).length;

/** The goals with one exercise's goal set; a null/invalid target removes it. A new target starts "not reached yet".
 *  The change is stamped `now`, and always later than what it replaces, so it wins even after a phone with a fast clock. */
export function withGoal(goals, id, target, now = Date.now()) {
  const cur = cleanGoals(goals);
  if (!validId(String(id))) return cur;
  const had = Object.hasOwn(cur, id) ? cur[id] : null;
  const at = Math.max(timeOf(now), (had?.at ?? 0) + 1);
  const t = cleanTarget(target);
  if (t == null) return had ? cleanGoals({ ...cur, [id]: { target: null, at } }) : cur;
  if (had?.target == null && liveCount(cur) >= GOALS_MAX) return cur;
  return { ...cur, [id]: { target: t, at } };
}

/** Two copies of the goals into one (OUR DESIGN, Elia 31.12): for each exercise the latest change wins, on a tie this phone's.
 *  The same goal reached on either phone stays reached, so it is not celebrated twice. */
export function mergeGoals(mine, theirs) {
  const a = cleanGoals(mine), out = { ...a };
  for (const [id, g] of Object.entries(cleanGoals(theirs))) {
    const m = Object.hasOwn(a, id) ? a[id] : null;
    if (!m || (g.at ?? 0) > (m.at ?? 0)) out[id] = g;
    else if (g.done && m.target === g.target && (m.at ?? 0) === (g.at ?? 0)) out[id] = { ...m, done: true };
  }
  return cleanGoals(out);
}

export const goalOf = (goals, id) => (Object.hasOwn(goals ?? {}, id) && goals[id]?.target != null ? goals[id] : null);

/** How far the best is: { pct: 0..100 (whole number), reached }. */
export function goalProgress(best, target) {
  if (!(target > 0)) return { pct: 0, reached: false };
  const b = Number(best) > 0 ? Number(best) : 0;
  return { pct: Math.min(100, Math.floor((b / target) * 100)), reached: b >= target };
}

/** Goals reached and not yet celebrated: [{ id, target, best }]. */
export function newlyReached(goals, workouts, byId) {
  const out = [];
  for (const [id, g] of Object.entries(cleanGoals(goals))) {
    if (g.target == null || g.done || !byId[id]) continue;
    const series = e1rmSeries(workouts, id, byId);
    const best = series.length ? Math.max(...series.map((p) => p.v)) : 0;
    if (best >= g.target) out.push({ id, target: g.target, best });
  }
  return out;
}

/** The goals with these exercises marked as celebrated. */
export function markReached(goals, ids) {
  const cur = cleanGoals(goals);
  return Object.fromEntries(Object.entries(cur).map(([id, g]) => [id, ids.includes(id) ? { ...g, done: true } : g]));
}
