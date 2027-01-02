// Daily and weekly quests (they give rank LP, not drachmas, since v1.36). Deterministic from the local date: no rerolls, reset at local midnight / Monday 00:00. Pure.
import { hashSeed, mulberry32 } from './generator.mjs';
import { weekStart } from './charts.mjs';
import { dateKey } from './workout.mjs';
import { isValid, workingSetsOf, prSetsOf } from './game.mjs';
import { RANK_GROUPS } from './ranks.mjs';
import { addDays } from './streak.mjs';
import { frozenBetween } from './war.mjs';

export const DAILY_COUNT = 3;

function shuffled(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Quests of the day: 3 daily distinct quests (same every time for that date). */
export function dailyQuests(pool, dayKey) {
  const rng = mulberry32(hashSeed(`daily:${dayKey}`));
  return shuffled(pool.daily, rng).slice(0, DAILY_COUNT).map((q) => ({ ...q, period: 'daily', key: dayKey, claimKey: `d:${dayKey}:${q.id}`, group: q.param === 'group' ? RANK_GROUPS[Math.floor(rng() * RANK_GROUPS.length)] : null, reward: pool.reward.daily }));
}
/** The weekly quest (Monday-based week of the given date). */
export function weeklyQuest(pool, dayKey, nowMs) {
  const [y, m, d] = dayKey.split('-').map(Number);
  const wk = dateKey(weekStart(new Date(y, m - 1, d, 12).getTime()));
  const rng = mulberry32(hashSeed(`weekly:${wk}`));
  const q = shuffled(pool.weekly, rng)[0];
  return { ...q, period: 'weekly', key: wk, claimKey: `w:${wk}:${q.id}`, group: null, reward: pool.reward.weekly };
}

const inPeriod = (q, w) => (q.period === 'daily' ? w.dateKey === q.key : dateKey(weekStart(w.startedMs)) === q.key);

/** Progress of a quest from valid workouts (derived, so edits and deletes stay consistent). `all` = every workout, used for "never done before". */
export function questProgress(q, workouts, byId) {
  const valid = workouts.filter(isValid);
  const inP = valid.filter((w) => inPeriod(q, w));
  switch (q.metric) {
    case 'workouts': return inP.length;
    case 'sets': return inP.reduce((n, w) => n + workingSetsOf(w), 0);
    case 'prs': return inP.reduce((n, w) => n + prSetsOf(w), 0);
    case 'volume': return inP.reduce((n, w) => n + (w.stats?.volume ?? 0), 0);
    case 'sets_group': return inP.reduce((n, w) => n + w.entries.reduce((m, e) => m + (byId[e.exerciseId]?.muscleGroup === q.group ? e.sets.filter((s) => s.done && s.type !== 'warmup').length : 0), 0), 0);
    case 'groups': {
      const g = new Set();
      for (const w of inP) for (const e of w.entries) { const mg = byId[e.exerciseId]?.muscleGroup; if (RANK_GROUPS.includes(mg) && e.sets.some((s) => s.done && s.type !== 'warmup')) g.add(mg); }
      return g.size;
    }
    case 'new_exercises': {
      const firstSeen = new Map();
      for (const w of [...valid].sort((a, b) => a.startedMs - b.startedMs)) for (const e of w.entries) if (e.sets.some((s) => s.done) && !firstSeen.has(e.exerciseId)) firstSeen.set(e.exerciseId, w);
      let n = 0; for (const w of firstSeen.values()) if (inPeriod(q, w)) n++;
      return n;
    }
    default: return 0;
  }
}

/** [{...quest, progress, complete, claimed}] for today (3 daily + the weekly one). */
export function questBoard(pool, dayKey, nowMs, workouts, byId, claimed = {}) {
  return [...dailyQuests(pool, dayKey), weeklyQuest(pool, dayKey, nowMs)].map((q) => {
    const progress = Math.min(q.target, questProgress(q, workouts, byId));
    return { ...q, progress, complete: progress >= q.target, claimed: !!claimed[q.claimKey] };
  });
}
export function claimQuest(game, board, claimKey, nowMs) {
  const q = board.find((x) => x.claimKey === claimKey);
  if (!q || !q.complete || game.quests.claimed[claimKey]) return null;
  const g = structuredClone(game);
  g.quests.claimed[claimKey] = nowMs;
  // v1.36: a quest gives rank points (LP, see bonus.mjs), no drachmas. The claim time is what counts.
  // keep the record small: forget claims older than 60 days of keys
  return { game: g, reward: q.reward };
}

/** OUR DESIGN (improvements thread, 16.12): how many days back a finished quest is still collected for you. */
export const AUTO_CLAIM_DAYS = 7;
const localMs = (key, plusDays = 0) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d + plusDays).getTime(); };

/**
 * A quest you finished but never tapped "collect" on is collected for you when its period is over (the day for a daily quest,
 * the week for the weekly one), so it no longer disappears at midnight. Looks back AUTO_CLAIM_DAYS days. The claim is stamped with
 * the END of the quest's period (never later than now), so it earns no more rank points than a tap on that day would have.
 * -> { game, claimed: [claimKey...] } or null when there is nothing to collect. Pure.
 */
export function autoClaimPast(game, pool, todayKey, nowMs, workouts, byId) {
  if (!pool?.daily?.length || !pool?.weekly?.length || !game?.quests?.claimed) return null;
  const mine = [];
  const seen = new Set();
  // wartime days do not count towards the look-back: the app was closed, nobody could tap "collect"
  for (let i = 1, counted = 0; counted < AUTO_CLAIM_DAYS && i <= 400; i++) {
    const day = addDays(todayKey, -i);
    counted += 1 - frozenBetween(addDays(day, -1), day);
    mine.push(...dailyQuests(pool, day).map((q) => ({ q, endMs: localMs(q.key, 1) - 1 })));
    const wq = weeklyQuest(pool, day, nowMs);
    if (!seen.has(wq.claimKey)) { seen.add(wq.claimKey); mine.push({ q: wq, endMs: localMs(wq.key, 7) - 1 }); }
  }
  const g = structuredClone(game);
  const claimed = [];
  for (const { q, endMs } of mine) {
    if (endMs >= nowMs - 1 || g.quests.claimed[q.claimKey]) continue; // not over yet (this week's quest) or already collected
    if (questProgress(q, workouts, byId) < q.target) continue;
    g.quests.claimed[q.claimKey] = Math.min(endMs, nowMs);
    claimed.push(q.claimKey);
  }
  return claimed.length ? { game: g, claimed } : null;
}
