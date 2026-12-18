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
// (quadratic; 40,000 sets of one exercise froze the app, and ~120k threw RangeError). A tracker keeps the same answers with a
// running best and a treap keyed by time that holds the best metric of each subtree, so "best of the previous 7 days" is one
// range query: O(log n) for ANY order of doneAt (round 2: an out-of-order history made the first version scan the window per set).
// doneAt is read as Number(doneAt), as the old comparisons did (a numeric string works; NaN / undefined never match a window).
let treapSeed = 12345; // fixed seed: same shape every run (answers never depend on it)
const prio = () => (treapSeed = (treapSeed * 1103515245 + 12345) % 2147483648);
const mxOf = (n) => (n ? n.mx : -Infinity);
const upd = (n) => { n.mx = Math.max(n.m, mxOf(n.l), mxOf(n.r)); return n; };
function insertNode(n, x) {
  if (!n) return x;
  if (x.k < n.k) {
    n.l = insertNode(n.l, x);
    if (n.l.p > n.p) { const l = n.l; n.l = l.r; l.r = upd(n); return upd(l); }
  } else {
    n.r = insertNode(n.r, x);
    if (n.r.p > n.p) { const r = n.r; n.r = r.l; r.l = upd(n); return upd(r); }
  }
  return upd(n);
}
export function newTracker(list = []) {
  const t = { items: [], root: null, best: 0 };
  for (const h of list) pushTracked(t, h);
  return t;
}
export function pushTracked(t, h) {
  t.items.push(h);
  const k = Number(h.at);
  if (k === k) t.root = insertNode(t.root, { k, m: h.metric, mx: h.metric, p: prio(), l: null, r: null });
  if (h.metric > t.best) t.best = h.metric;
}
/** Best metric among nodes with lo <= key <= hi. */
function rangeMax(root, lo, hi) {
  let n = root;
  while (n && (n.k < lo || n.k > hi)) n = n.k < lo ? n.r : n.l;
  if (!n) return -Infinity;
  let best = n.m;
  for (let c = n.l; c;) { if (c.k < lo) c = c.r; else { if (c.m > best) best = c.m; if (c.r && c.r.mx > best) best = c.r.mx; c = c.l; } }
  for (let c = n.r; c;) { if (c.k > hi) c = c.l; else { if (c.m > best) best = c.m; if (c.l && c.l.mx > best) best = c.l.mx; c = c.r; } }
  return best;
}
function evaluateTracked({ metric, at, tracker: t }) {
  if (!t.items.length) return { first: true, weekly: false, allTime: false };
  const q = Number(at), recentMax = q === q ? rangeMax(t.root, q - WEEK_MS, q) : -Infinity;
  return { first: false, weekly: recentMax > -Infinity && metric > recentMax, allTime: metric > t.best };
}
