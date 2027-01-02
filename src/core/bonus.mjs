// Rank bonuses on top of strength (OUR DESIGN, v1.34). Strength (your best sets) stays the main thing; these are the other ways to rise
// when you cannot add weight. Each one has its own maximum. Everything is worked out from your workouts, so all of them except the
// activity points fade by themselves if you stop. Pure.
import { consistencyBonus, BONUS } from './consistency.mjs';
import { muscleRatings } from './ranks.mjs';
import { isValidWorkout } from './game.mjs';
import { dateKey } from './workout.mjs';
import { shiftInputs } from './pause.mjs';
import { warIntervals } from './war.mjs';

export const PARTS = Object.freeze({
  // v1.54 (Elia 01.12: "a mix of everything"): strength stays the base, permanent activity points (up to 100) replace the
  // workout milestones. The parts that fade: 379 in v1.53, 50 in v1.54.0, 300 since v1.54.4 (Elia 02.12, after dropping
  // about 8 divisions: at most 400 on top of strength in total).
  VOLUME_MAX: 36,          // this week's volume vs your average week over the 4 weeks before: 1.2 points per 1% more, up to +30%
  VOLUME_PER_PCT: 1.2,
  COVER_PER_GROUP: 2.4,    // points per main muscle group trained in the last 7 days (rounded)
  COVER_MAX: 24,
  BALANCE_MAX: 12,         // weakest main group relative to your strongest one (needs all 10 groups ranked)
  GOAL_WEEKS: 5,           // the current week and the 4 before it
  GOAL_POINTS_PER_WEEK: 6, // for each week with at least your weekly goal of training days
  GOAL_MAX: 30,
  QUEST_DAILY_LP: 6,       // v1.36: quests give rank points (LP). A claimed daily quest counts for 6 ...
  QUEST_WEEKLY_LP: 24,     // ... and the weekly one for 24, for 28 days after you claim it
  QUEST_WINDOW_DAYS: 28,
  QUEST_MAX: 78,
  WOD_LP: 12,              // v1.45: each benchmark workout (Cindy, Fran, Murph...) done in the last 28 days ...
  WOD_PR_LP: 6,            // ... and 6 more when it was a personal best
  WOD_WINDOW_DAYS: 28,
  WOD_MAX: 36,
  // v1.54, permanent (never fades): 2 points per training day with a valid workout (one day counts once) and 1 per all-time
  // personal record set that day (at most 2 a day). OUR DESIGN, from the activity-points draft.
  ACTIVITY_PER_DAY: 2,
  ACTIVITY_PER_PR: 1,
  ACTIVITY_PR_PER_DAY_MAX: 2,
  ACTIVITY_MAX: 100,
})
export const MAIN_GROUPS = Object.freeze(['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'abs']);

let questClaims = {};
/** The claimed quests ({ claimKey: claimedAtMs }) come from the game state; the app sets them here so the pure rank code can count them. */
export const setQuestClaims = (map) => { questClaims = map && typeof map === 'object' ? map : {}; };

let pauseList = [];
/** Pause mode (Settings): the app sets the paused days here; inside them the rank bonus does not fade (see pause.mjs). */
export const setPauses = (list) => { pauseList = Array.isArray(list) ? list : []; };

let defaultGoal = 3;
/** The weekly goal (training days) comes from Settings; the app sets it here so the pure rank code can use it. */
export const setWeeklyGoal = (n) => { defaultGoal = Math.min(7, Math.max(1, Math.round(Number(n)) || 3)); };

const DAY = 86400000;
const dayStart = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const mondayOf = (ms) => { const d = new Date(dayStart(ms)); return d.getTime() - ((d.getDay() + 6) % 7) * DAY; };

/** This week's (last 7 days) volume against the average week of the 28 days before. */
export function volumeBonus(workouts, now) {
  const vol = (w) => w.stats?.volume ?? 0;
  const done = workouts.filter((w) => w.endedMs && w.endedMs <= now);
  const cur = done.filter((w) => now - w.endedMs < 7 * DAY).reduce((n, w) => n + vol(w), 0);
  const prior = done.filter((w) => now - w.endedMs >= 7 * DAY && now - w.endedMs < 35 * DAY);
  const avg = prior.reduce((n, w) => n + vol(w), 0) / 4;
  if (prior.length < 2 || !(avg > 0)) return { points: 0, pct: 0, week: Math.round(cur), avg: Math.round(avg || 0) };
  const pct = Math.round((cur / avg - 1) * 100);
  return { points: Math.max(0, Math.min(PARTS.VOLUME_MAX, Math.floor(pct * PARTS.VOLUME_PER_PCT))), pct, week: Math.round(cur), avg: Math.round(avg) };
}

/** Main muscle groups trained in the last 7 days + how even your group ratings are. */
export function balanceBonus(workouts, byId, ratings, now) {
  const hit = new Set();
  for (const w of workouts) {
    if (!w.endedMs || w.endedMs > now || now - w.endedMs >= 7 * DAY) continue;
    for (const e of w.entries ?? []) {
      const g = byId[e.exerciseId]?.muscleGroup;
      if (MAIN_GROUPS.includes(g) && e.sets?.some((s) => s.done && s.type !== 'warmup')) hit.add(g);
    }
  }
  const coverPoints = Math.min(PARTS.COVER_MAX, Math.round(hit.size * PARTS.COVER_PER_GROUP));
  const g = muscleRatings(ratings ?? {}, byId);
  const list = MAIN_GROUPS.map((x) => g[x] ?? 0);
  const balancePoints = list.every((r) => r > 0) ? Math.round((PARTS.BALANCE_MAX * Math.min(...list)) / Math.max(...list)) : 0;
  return { cover: hit.size, trained: [...hit], coverPoints, balancePoints, points: coverPoints + balancePoints };
}

/** Permanent activity points (v1.54): 2 per training day with a valid workout, +1 per all-time PR set that day (at most 2), up to 100. */
export function activityBonus(workouts, now = Infinity) {
  const dayOf = (w) => w.dateKey ?? dateKey(w.endedMs);
  const byDay = new Map();
  for (const w of workouts) {
    if (!w.endedMs || w.endedMs > now || !isValidWorkout(w)) continue;
    const prs = w.wod ? (w.wod.pr ? 1 : 0) : (w.entries ?? []).reduce((n, e) => n + (e.sets ?? []).filter((s) => s.done && s.type !== 'warmup' && s.prAllTime).length, 0);
    const k = dayOf(w);
    byDay.set(k, (byDay.get(k) ?? 0) + prs);
  }
  let raw = 0, prs = 0;
  for (const n of byDay.values()) { const p = Math.min(PARTS.ACTIVITY_PR_PER_DAY_MAX, n); prs += p; raw += PARTS.ACTIVITY_PER_DAY + p * PARTS.ACTIVITY_PER_PR; }
  return { points: Math.min(PARTS.ACTIVITY_MAX, raw), days: byDay.size, prs };
}

/** LP from quests you claimed in the last 28 days (daily keys start with 'd:', the weekly one with 'w:'). */
export function questBonus(claims, now) {
  let sum = 0, count = 0;
  for (const [key, at] of Object.entries(claims ?? {})) {
    if (!(Number(at) > 0) || now - at >= PARTS.QUEST_WINDOW_DAYS * DAY || at > now + DAY) continue;
    sum += key.startsWith('w:') ? PARTS.QUEST_WEEKLY_LP : PARTS.QUEST_DAILY_LP; count++;
  }
  return { points: Math.min(PARTS.QUEST_MAX, sum), claimed: count };
}

/** Benchmark workouts (WODs) in the last 28 days: 5 each, 5 more for a personal best (OUR DESIGN, v1.45). */
export function wodBonus(workouts, now) {
  const recent = workouts.filter((w) => w.wod && w.endedMs && w.endedMs <= now && now - w.endedMs < PARTS.WOD_WINDOW_DAYS * DAY);
  const prs = recent.filter((w) => w.wod.pr).length;
  return { points: Math.min(PARTS.WOD_MAX, recent.length * PARTS.WOD_LP + prs * PARTS.WOD_PR_LP), done: recent.length, prs };
}

/** Weeks (Monday to Sunday, the current one and the 4 before) with at least `goal` training days. */
export function goalBonus(workouts, now, goal = defaultGoal) {
  const days = new Set(workouts.filter((w) => w.endedMs && w.endedMs <= now).map((w) => dayStart(w.endedMs)));
  const thisMonday = mondayOf(now);
  let weeks = 0;
  for (let i = 0; i < PARTS.GOAL_WEEKS; i++) {
    const start = thisMonday - i * 7 * DAY;
    let n = 0;
    for (let d = 0; d < 7; d++) if (days.has(start + d * DAY)) n++;
    if (n >= goal) weeks++;
  }
  return { points: Math.min(PARTS.GOAL_MAX, weeks * PARTS.GOAL_POINTS_PER_WEEK), weeks, goal };
}

/**
 * Everything that adds to the overall rating besides strength. `ratings` is { exerciseId: bestRating }.
 * Returns { total, max, parts: { consistency, volume, balance, activity, goal, quests, wods } } (each part has its own `points`).
 */
export function rankBonus(args = {}) {
  const { byId, ratings, weeklyGoal } = args;
  // Paused days are cut out of the timeline (pause.mjs): with no pause the very same objects come back.
  const { workouts, now, claims } = shiftInputs({ workouts: args.workouts, claims: args.claims ?? questClaims, now: args.now ?? Date.now() }, pauseList, warIntervals());
  const consistency = consistencyBonus(workouts, now);
  const volume = volumeBonus(workouts, now);
  const balance = balanceBonus(workouts, byId, ratings, now);
  const activity = activityBonus(workouts, now);
  const goal = goalBonus(workouts, now, weeklyGoal ?? defaultGoal);
  const quests = questBonus(claims, now);
  const wods = wodBonus(workouts, now);
  const parts = { consistency: { ...consistency, points: consistency.total }, volume, balance, activity, goal, quests, wods };
  const total = Object.values(parts).reduce((n, p) => n + p.points, 0);
  return { total, max: MAX_BONUS, parts };
}
export const MAX_BONUS = BONUS.MAX + PARTS.VOLUME_MAX + PARTS.COVER_MAX + PARTS.BALANCE_MAX + PARTS.GOAL_MAX + PARTS.QUEST_MAX + PARTS.WOD_MAX + PARTS.ACTIVITY_MAX;
/** The parts that fade when you stop (everything except activity): at most 300. */
export const MAX_FADING = MAX_BONUS - PARTS.ACTIVITY_MAX;
