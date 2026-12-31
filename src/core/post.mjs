// Posting a workout, recalculating history, and rank changes. Pure.
import { estimateOneRM, ratingForSet, isDuration, tierFor, TIERS, muscleRatings, overallRating } from './ranks.mjs';
import { rankBonus } from './bonus.mjs';
import { metricOf, evaluatePR, newTracker, pushTracked } from './prs.mjs';
import { compactForPost, isWorking, stats, SCHEMA_VERSION } from './workout.mjs';
import { entryKey, entryBar, ratedAs } from './bars.mjs';

const bw = (s, fallback) => (s.bwAtSet > 0 ? s.bwAtSet : fallback);

const everyKey = (exerciseId) => `*${exerciseId}`; // all sets of an exercise, whatever the bar
function trackerAt(events, key) {
  let hist = events.get(key);
  if (!hist || Array.isArray(hist)) { hist = newTracker(hist ?? []); events.set(key, hist); }
  return hist;
}

/** Recompute oneRM / rating / PR flags of every done set of one workout, given earlier history. Mutates w. */
export function computeWorkout(w, events, byId) {
  const sets = [];
  let seq = 0;
  for (const e of w.entries) for (const s of e.sets) if (s.done) sets.push({ e, s, order: s.doneAt ?? w.startedMs + seq++ });
  sets.sort((a, b) => a.order - b.order);
  for (const { e, s, order } of sets) {
    const ex = byId[e.exerciseId];
    delete s.rating; delete s.oneRM; delete s.metric; delete s.prFirst; delete s.prWeekly; delete s.prAllTime;
    if (!ex) continue;
    s.doneAt = s.doneAt ?? order;
    if (s.type === 'warmup') continue;
    const b = bw(s, 0);
    const metric = metricOf(ex, s, b);
    s.metric = Math.round(metric * 100) / 100;
    if (ex.ranked && isDuration(ex)) {
      s.rating = ratingForSet(ex, { weight: 0, reps: Number(s.reps) || 0 }, b, w.sex ?? 'm');
    } else if (ex.ranked && b > 0) {
      s.oneRM = Math.round(estimateOneRM(ex, Number(s.weight) || 0, Number(s.reps) || 0, b) * 10) / 10;
      // a bar with published numbers has its own threshold (see BAR_FACTORS); every set without a bar rates exactly as before
      s.rating = ratingForSet(ratedAs(ex, entryBar(e, ex)), { weight: Number(s.weight) || 0, reps: Number(s.reps) || 0 }, b, w.sex ?? 'm');
    }
    // Records (OUR DESIGN). Since the bar choice was removed (27.12) a workout marked `allBars` is compared with every set of the exercise.
    // Workouts logged before keep the comparison they had (per bar; no bar = the exercise's own key), so no old record mark moves.
    const own = trackerAt(events, entryKey(e, ex)), every = trackerAt(events, everyKey(e.exerciseId));
    const pr = evaluatePR({ metric, at: s.doneAt, history: w.allBars ? every : own });
    s.prFirst = pr.first; s.prWeekly = pr.weekly; s.prAllTime = pr.allTime;
    if (metric > 0) { pushTracked(own, { metric, at: s.doneAt }); pushTracked(every, { metric, at: s.doneAt }); }
  }
  return w;
}

/** Recompute all workouts in chronological order (history-dependent PR flags). Mutates and returns the sorted list. */
export function recalcAll(workouts, byId) {
  const sorted = [...workouts].sort((a, b) => a.startedMs - b.startedMs);
  const events = new Map();
  for (const w of sorted) { computeWorkout(w, events, byId); w.stats = stats(w, byId); }
  return sorted;
}

/** Best rating ever per ranked exercise: { exerciseId: {rating, oneRM, dateKey, workoutId, weight, reps} } */
export function bestsFrom(workouts) {
  const bests = {};
  for (const w of workouts) for (const e of w.entries) for (const s of e.sets) {
    if (!isWorking(s) || !(s.rating > 0)) continue;
    const cur = bests[e.exerciseId];
    if (!cur || s.rating > cur.rating) bests[e.exerciseId] = { rating: s.rating, oneRM: s.oneRM, dateKey: w.dateKey, workoutId: w.id, weight: s.weight, reps: s.reps };
  }
  return bests;
}
export const ratingsOf = (bests) => Object.fromEntries(Object.entries(bests).map(([id, b]) => [id, b.rating]));

/** Tier index * 5 + division (V=0..I=4). Greek God = 45. */
export function rankIndex(rating) {
  const t = tierFor(rating);
  if (t.unranked) return -1;
  if (t.tier === 'greekgod') return TIERS.length * 5 - 5;
  return TIERS.findIndex((x) => x.id === t.tier) * 5 + t.divisionIndex;
}

/** { kind: 'first' | 'up', from, to } or null. `before`/`after` come from overallRating(). */
export function rankChange(before, after) {
  if (after.pending) return null;
  if (before.pending) return { kind: 'first', from: null, to: tierFor(after.rating) };
  return rankIndex(after.rating) > rankIndex(before.rating) ? { kind: 'up', from: tierFor(before.rating), to: tierFor(after.rating) } : null;
}

export function postWorkout({ draft, workouts, now, byId, sex = 'm' }) {
  const w = structuredClone(draft);
  compactForPost(w);
  w.schemaVersion = SCHEMA_VERSION;
  w.allBars = true; // records compare with every set of the exercise (also for a draft started before this version)
  w.endedMs = now; w.endedAt = new Date(now).toISOString(); w.sex = sex; w.timer = null;
  const beforeBests = bestsFrom(workouts);
  const all = recalcAll([...workouts.map((x) => structuredClone(x)), w], byId);
  const posted = all.find((x) => x.id === w.id);
  const afterBests = bestsFrom(all);
  const rb = ratingsOf(beforeBests), ra = ratingsOf(afterBests);
  const overallBefore = overallRating(rb, byId, rankBonus({ workouts, byId, ratings: rb, now }).total), overallAfter = overallRating(ra, byId, rankBonus({ workouts: all, byId, ratings: ra, now }).total);
  const mb = muscleRatings(rb, byId), ma = muscleRatings(ra, byId);
  const ratingChanges = Object.keys(ra).filter((id) => ra[id] > (rb[id] ?? 0)).map((id) => ({ exerciseId: id, before: rb[id] ?? 0, after: ra[id] }));
  const prs = [];
  for (const e of posted.entries) for (const s of e.sets) {
    if (s.prAllTime) prs.push({ exerciseId: e.exerciseId, idx: s.idx, kind: 'allTime' });
    else if (s.prWeekly) prs.push({ exerciseId: e.exerciseId, idx: s.idx, kind: 'weekly' });
    else if (s.prFirst) prs.push({ exerciseId: e.exerciseId, idx: s.idx, kind: 'first' });
  }
  return {
    workout: posted, workouts: all, bests: afterBests,
    summary: {
      stats: posted.stats, ratingChanges, prs, overallBefore, overallAfter, rankChange: rankChange(overallBefore, overallAfter),
      muscleChanges: Object.keys(ma).filter((g) => ma[g] > mb[g]).map((g) => ({ group: g, before: mb[g], after: ma[g] })),
    },
  };
}

/** Delete or edit helpers: run after changing `workouts`; returns { workouts, bests, overall }. */
export function afterEdit(workouts, byId, now = Date.now()) {
  const all = recalcAll(workouts, byId);
  const bests = bestsFrom(all);
  return { workouts: all, bests, overall: overallRating(ratingsOf(bests), byId, rankBonus({ workouts: all, byId, ratings: ratingsOf(bests), now }).total) };
}

/** Map key -> [{metric, at}] from posted workouts (done, non-warm-up sets). Keys: the exercise id (plus the bar on old sets), and one for all of its sets. */
export function buildEvents(workouts, byId = {}) {
  const events = new Map();
  for (const w of workouts) for (const e of w.entries) for (const s of e.sets) {
    if (!isWorking(s) || !(s.metric > 0)) continue;
    const key = byId[e.exerciseId] ? entryKey(e, byId[e.exerciseId]) : e.exerciseId;
    for (const k of [key, everyKey(e.exerciseId)]) {
      const list = events.get(k) ?? [];
      list.push({ metric: s.metric, at: s.doneAt ?? w.endedMs ?? w.startedMs });
      events.set(k, list);
    }
  }
  return events;
}

/** The rating change shown big on the result screen (OUR DESIGN, redesign). The first rating is shown as the rating the
 *  person sees everywhere (with a crew leader's adjust, floored at 1); a change is the real strength change (the adjust
 *  cancels out). null when still pending or when nothing changed (no big "+0"). */
export function ratingDelta(before, after, adjust = 0) {
  if (!after || after.pending) return null;
  if (!before || before.pending) return { kind: 'first', n: Math.max(1, Math.round(after.rating + (Number(adjust) || 0))) };
  const n = Math.round(after.rating) - Math.round(before.rating);
  return n ? { kind: 'change', n } : null;
}
