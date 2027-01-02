// Pause mode (OUR DESIGN, improvements thread 16.12, Elia's doc item 4.3). Sickness, a trip or exams: up to 14 days, twice a calendar year,
// during which the rank bonus does not fade. Pure.
//
// How: the days inside a pause are cut out of the timeline the bonus is worked out on. Every time (the workouts, the claimed quests,
// "now") is moved back by the length of the pauses before it, so 14 paused days leave the 7/28-day windows exactly where they were.
// The permanent activity points and the strength part of the rank never change. Per phone, like the weekly goal in Settings.
import { addDays } from './streak.mjs';

export const PAUSE_MAX_DAYS = 14;
export const PAUSE_MAX_PER_YEAR = 2;
const KEY = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86400000;
const localMs = (key, plusDays = 0) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d + plusDays).getTime(); };
const daysBetween = (a, b) => Math.round((localMs(b) - localMs(a)) / DAY);
const validKey = (k) => typeof k === 'string' && KEY.test(k) && !Number.isNaN(new Date(`${k}T00:00:00`).getTime());

/** A saved list of pauses, made safe: [{ from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' }], at most 14 days each, sorted, no overlaps, at most 8 kept. */
export function cleanPauses(raw) {
  if (!Array.isArray(raw)) return [];
  const list = raw
    .filter((p) => p && typeof p === 'object' && validKey(p.from) && validKey(p.to) && p.from <= p.to && daysBetween(p.from, p.to) + 1 <= PAUSE_MAX_DAYS)
    .map((p) => ({ from: p.from, to: p.to }))
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const out = [];
  const perYear = {};
  for (const p of list) {
    const y = p.from.slice(0, 4);
    if ((out.length && p.from <= out[out.length - 1].to) || (perYear[y] ?? 0) >= PAUSE_MAX_PER_YEAR) continue; // overlapping, or a third one in a year (a changed backup cannot add more)
    perYear[y] = (perYear[y] ?? 0) + 1; out.push(p);
  }
  return out.slice(-8);
}

/** The pause that covers today, or null. */
export const activePause = (pauses, todayKey) => cleanPauses(pauses).find((p) => p.from <= todayKey && todayKey <= p.to) ?? null;

/** How many pauses started this calendar year. */
export const pausesUsed = (pauses, todayKey) => cleanPauses(pauses).filter((p) => p.from.slice(0, 4) === String(todayKey).slice(0, 4)).length;

/** Can a new pause start today? -> { ok: true, maxDays } or { ok: false, reason: 'active' | 'year' }. */
export function canStartPause(pauses, todayKey) {
  if (activePause(pauses, todayKey)) return { ok: false, reason: 'active' };
  if (pausesUsed(pauses, todayKey) >= PAUSE_MAX_PER_YEAR) return { ok: false, reason: 'year' };
  return { ok: true, maxDays: PAUSE_MAX_DAYS };
}

/** Starts a pause today for `days` days (1 to 14). Returns the new list, or the same list when it is not allowed. */
export function startPause(pauses, todayKey, days) {
  const n = Math.min(PAUSE_MAX_DAYS, Math.max(1, Math.round(Number(days)) || 0));
  if (!canStartPause(pauses, todayKey).ok || !n) return cleanPauses(pauses);
  return cleanPauses([...cleanPauses(pauses), { from: todayKey, to: addDays(todayKey, n - 1) }]);
}

/** Ends today's pause early: it now stops yesterday (a pause that began today disappears and is not counted). */
export function endPause(pauses, todayKey) {
  const list = cleanPauses(pauses);
  return cleanPauses(list.flatMap((p) => (p.from <= todayKey && todayKey <= p.to ? (p.from === todayKey ? [] : [{ from: p.from, to: addDays(todayKey, -1) }]) : [p])));
}

/** Pauses as [startMs, endMs) in this phone's local time. */
export const intervals = (pauses) => cleanPauses(pauses).map((p) => [localMs(p.from), localMs(p.to, 1)]);

/** Overlapping intervals become one, so no day is cut twice. */
function merge(ivs) {
  const out = [];
  for (const [a, b] of [...ivs].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}

/** A time moved back by the length of the pauses before it. A time inside a pause lands on the start of that pause. */
export function shiftTime(ms, ivs) {
  let cut = 0;
  for (const [a, b] of ivs) { if (ms <= a) break; cut += Math.min(ms, b) - a; }
  return ms - cut;
}

/** The inputs of the rank bonus on the shifted timeline. With no pauses the same objects come back untouched. */
export function shiftInputs({ workouts, claims, now }, pauses, extra = []) {
  const ivs = merge([...intervals(pauses), ...extra]); // `extra`: wartime (war.mjs), not counted against the yearly pauses
  if (!ivs.length) return { workouts, claims, now };
  const sh = (ms) => (Number.isFinite(ms) ? shiftTime(ms, ivs) : ms);
  return {
    now: sh(now),
    workouts: (workouts ?? []).map((w) => ({ ...w, startedMs: sh(w.startedMs), endedMs: sh(w.endedMs) })),
    claims: Object.fromEntries(Object.entries(claims ?? {}).map(([k, at]) => [k, sh(Number(at))])),
  };
}
