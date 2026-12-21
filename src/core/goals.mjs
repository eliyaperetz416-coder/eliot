// A goal for one exercise ("bench 100 kg"): the number you want your best to reach. OUR DESIGN (Elia 21.12). Pure.
// The goal is compared with the same best number the exercise page already shows, so it never changes ranks, points or drachmas.
// It lives on THIS phone only (IndexedDB kv key `goals`): not in the backup file, not in the account copy, nothing goes to the server.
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

/** Saved goals made safe: { exerciseId: { target, done? } }. Bad ids, bad numbers and entries past GOALS_MAX are dropped. */
export function cleanGoals(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = [];
  for (const [id, g] of Object.entries(raw)) {
    if (out.length >= GOALS_MAX) break;
    if (!ID.test(id) || id === '__proto__' || !g || typeof g !== 'object') continue;
    const target = cleanTarget(g.target);
    if (target == null) continue;
    out.push([id, g.done === true ? { target, done: true } : { target }]);
  }
  return Object.fromEntries(out); // fromEntries never touches the prototype
}

/** The goals with one exercise's goal set; a null/invalid target removes it. A new target starts "not reached yet". */
export function withGoal(goals, id, target) {
  const cur = cleanGoals(goals);
  if (!ID.test(String(id)) || id === '__proto__') return cur;
  const t = cleanTarget(target);
  const rest = Object.entries(cur).filter(([k]) => k !== id);
  if (t == null) return Object.fromEntries(rest);
  if (rest.length >= GOALS_MAX) return cur;
  return Object.fromEntries([...rest, [id, { target: t }]]);
}

export const goalOf = (goals, id) => (Object.hasOwn(goals ?? {}, id) ? goals[id] : null);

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
    if (g.done || !byId[id]) continue;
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
