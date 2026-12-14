// XP, levels, drachmas and the valid-workout rule. All numbers are OUR DESIGN. Pure.
export const MIN_VALID_SETS = 3;
export const MAX_REWARDED_PER_DAY = 2;
export const XP_PER_SET = 10, XP_SET_CAP = 40, XP_PER_PR = 25, XP_WORKOUT = 50;
export const DRACHMA_WORKOUT = 20, DRACHMA_PER_SET = 3, DRACHMA_SET_PART_CAP = 60, DRACHMA_PER_PR = 15;
export const DRACHMA_DAILY_QUEST = 15, DRACHMA_WEEKLY_QUEST = 60;
export const XP_SHAKE_MULTIPLIER = 2;
// A benchmark workout (WOD) stores a score, not sets (Elia 27.11: it earns like a workout of about 10 sets and uses the shake/boost)
export const WOD_XP = 100, WOD_DRACHMAS = 30;

/** XP needed to go from level n to n+1 (level 1 is the start). */
export const xpToNext = (n) => 100 + 25 * (n - 1);
export const XP_MAX = 1e9; // OUR DESIGN (security nightly 2026-12-14): far above anything earned in a lifetime of workouts
export function levelFromXp(xp) {
  // Security nightly 2026-12-14 (OUR DESIGN): the level comes from a formula, not one loop step per level, so a huge xp
  // (for example from a damaged cloud copy) cannot freeze the app. xp needed for level L: 100(L-1) + 12.5(L-1)(L-2).
  const x = Math.min(XP_MAX, Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0)));
  let level = Math.max(1, Math.floor(1 + (-87.5 + Math.sqrt(87.5 * 87.5 + 50 * x)) / 25));
  while (level > 1 && xpForLevel(level) > x) level -= 1;
  while (xpForLevel(level + 1) <= x) level += 1;
  let left = x - xpForLevel(level);
  return { level, into: left, need: xpToNext(level), progress: left / xpToNext(level) };
}
export const xpForLevel = (level) => { const k = Math.max(0, level - 1); return 100 * k + 12.5 * k * (k - 1); };

export const workingSetsOf = (w) => w.entries.reduce((n, e) => n + e.sets.filter((s) => s.done && s.type !== 'warmup').length, 0);
export const prSetsOf = (w) => w.entries.reduce((n, e) => n + e.sets.filter((s) => s.done && s.type !== 'warmup' && (s.prWeekly || s.prAllTime)).length, 0);
export const isValidWorkout = (w) => (w.wod ? !!w.wod.score : workingSetsOf(w) >= MIN_VALID_SETS);
/** Valid as stored (rewards decided when it was posted), or computed for older workouts. */
export const isValid = (w) => (w.rewards ? w.rewards.valid : isValidWorkout(w));

/** Base rewards of one rewarded workout (before XP Shake). */
export function workoutRewards(w) {
  if (w.wod) {
    const pr = w.wod.pr ? 1 : 0, prXp = XP_PER_PR * pr, prDr = DRACHMA_PER_PR * pr;
    return { sets: 0, prs: pr, xp: XP_WORKOUT + WOD_XP + prXp, drachmas: DRACHMA_WORKOUT + WOD_DRACHMAS + prDr,
      breakdown: { setXp: 0, wodXp: WOD_XP, prXp, completionXp: XP_WORKOUT, baseDrachmas: DRACHMA_WORKOUT, setDrachmas: 0, wodDrachmas: WOD_DRACHMAS, prDrachmas: prDr } };
  }
  const sets = workingSetsOf(w), prs = prSetsOf(w);
  const setXp = XP_PER_SET * Math.min(sets, XP_SET_CAP), prXp = XP_PER_PR * prs;
  const setDr = Math.min(DRACHMA_PER_SET * sets, DRACHMA_SET_PART_CAP), prDr = DRACHMA_PER_PR * prs;
  return { sets, prs, xp: setXp + prXp + XP_WORKOUT, drachmas: DRACHMA_WORKOUT + setDr + prDr, breakdown: { setXp, prXp, completionXp: XP_WORKOUT, baseDrachmas: DRACHMA_WORKOUT, setDrachmas: setDr, prDrachmas: prDr } };
}
