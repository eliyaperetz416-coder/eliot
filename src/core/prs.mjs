// PR logic (OUR interpretation of "vs last week"). Pure.
import { epley, effectiveLoad } from './ranks.mjs';

export const WEEK_MS = 7 * 24 * 3600 * 1000;
const UNRANKED_BW_FACTOR = 0.5; // OUR DESIGN: unranked bodyweight moves treat half the bodyweight as the base load

/** One comparable number per set. Estimated 1RM for lifts, reps/seconds for the rest. 0 = nothing to compare. */
export function metricOf(ex, set, bodyweightKg) {
  const reps = Number(set.reps) || 0;
  const w = Number(set.weight) || 0;
  if (!(reps > 0)) return 0;
  if (ex.type === 'time' || ex.type === 'cardio') return reps;
  if (ex.ranked) return epley(effectiveLoad(ex, w, bodyweightKg), reps);
  if (ex.type === 'bodyweight') return epley(Math.max(0, bodyweightKg * UNRANKED_BW_FACTOR + w), reps);
  return w > 0 ? epley(w, reps) : 0;
}

/**
 * history: [{metric, at}] of earlier counted sets of this exercise (posted workouts + earlier sets of this workout).
 * Returns { first, weekly, allTime }. Warm-ups are filtered out by the caller.
 */
export function evaluatePR({ metric, at, history }) {
  if (!(metric > 0)) return { first: false, weekly: false, allTime: false };
  if (history && history.items) return evaluateTracked({ metric, at, tracker: history });
  if (!history.length) return { first: true, weekly: false, allTime: false };
  const best = Math.max(...history.map((h) => h.metric));
  const recent = history.filter((h) => h.at >= at - WEEK_MS && h.at <= at);
  const weekly = recent.length > 0 && metric > Math.max(...recent.map((h) => h.metric));
  return { first: false, weekly, allTime: metric > best };
}

// Security nightly 2026-12-18 (OUR DESIGN): the old code spread the whole per-exercise history into Math.max for every set
// (quadratic; 40,000 sets of one exercise froze the app, and ~120k threw RangeError). A tracker keeps the same answers
// with a running best and a monotone window for the 7-day max (linear). If sets arrive out of time order it falls back to
// a plain loop over the items (same answer, no spread), which validData's total-sets cap keeps bounded.
export function newTracker(list = []) {
  const t = { items: [], sorted: [], best: 0, dq: [], head: 0, lastAt: -Infinity, fast: true };
  for (const h of list) pushTracked(t, h);
  return t;
}
export function pushTracked(t, h) {
  t.items.push(h);
  if (typeof h.at === 'number' && h.at === h.at) { // sorted by time for the out-of-order fallback (NaN / non-numbers never match a window)
    let lo = 0, hi = t.sorted.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (t.sorted[m].at <= h.at) lo = m + 1; else hi = m; }
    t.sorted.splice(lo, 0, h);
  }
  if (h.metric > t.best) t.best = h.metric;
  if (t.fast && typeof h.at === 'number' && h.at >= t.lastAt) {
    t.lastAt = h.at;
    while (t.dq.length > t.head && t.dq[t.dq.length - 1].metric <= h.metric) t.dq.pop();
    t.dq.push(h);
  } else t.fast = false;
}
function evaluateTracked({ metric, at, tracker: t }) {
  if (!t.items.length) return { first: true, weekly: false, allTime: false };
  let recentMax = -Infinity;
  if (t.fast && typeof at === 'number' && at >= t.lastAt) {
    t.lastAt = at;
    while (t.head < t.dq.length && t.dq[t.head].at < at - WEEK_MS) t.head++;
    if (t.head > 1024 && t.head * 2 > t.dq.length) { t.dq = t.dq.slice(t.head); t.head = 0; }
    if (t.head < t.dq.length) recentMax = t.dq[t.head].metric;
  } else {
    t.fast = false;
    const a = t.sorted, from = at - WEEK_MS;
    if (typeof at === 'number' && at === at) {
      let lo = 0, hi = a.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].at < from) lo = m + 1; else hi = m; }
      for (let i = lo; i < a.length && a[i].at <= at; i++) if (a[i].metric > recentMax) recentMax = a[i].metric;
    }
  }
  return { first: false, weekly: recentMax > -Infinity && metric > recentMax, allTime: metric > t.best };
}
