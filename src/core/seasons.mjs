// Seasons (OUR DESIGN, Elia 15.12): every 3 months is a season; the days you trained in it earn a medal. Pure.
// Calendar quarters: Winter (Jan-Mar), Spring (Apr-Jun), Summer (Jul-Sep), Autumn (Oct-Dec). A day counts once, however many workouts.
// The medal is worked out from the saved workouts every time, so nothing new is stored, nothing is paid, and ranks never change.
import { dateKey } from './workout.mjs';
import { diffDays } from './streak.mjs';

export const MEDALS = Object.freeze([{ id: 'bronze', days: 10 }, { id: 'silver', days: 25 }, { id: 'gold', days: 40 }]);
const dayOf = (w) => w.dateKey ?? dateKey(w.startedMs);
const pad = (n) => String(n).padStart(2, '0');

/** The season a date key belongs to. -> { id: '2026-4', year, q: 1..4, startKey, endKey } */
export function seasonOf(key) {
  const year = Number(key.slice(0, 4)), month = Number(key.slice(5, 7));
  const q = Math.floor((month - 1) / 3) + 1;
  const endMonth = q * 3;
  const endDay = new Date(Date.UTC(year, endMonth, 0)).getUTCDate();
  return { id: `${year}-${q}`, year, q, startKey: `${year}-${pad(endMonth - 2)}-01`, endKey: `${year}-${pad(endMonth)}-${pad(endDay)}` };
}

/** The best medal for a number of days: 'none' | 'bronze' | 'silver' | 'gold'. */
export function medalFor(days) {
  let m = 'none';
  for (const x of MEDALS) if (days >= x.days) m = x.id;
  return m;
}

/** The next medal to win: { id, days, need } or null when gold is reached. */
export function nextMedal(days) {
  const n = MEDALS.find((x) => days < x.days);
  return n ? { id: n.id, days: n.days, need: n.days - days } : null;
}

/**
 * The current season first, then older ones back to the first season that has a workout (at most 12 in all).
 * -> [{ id, year, q, days, medal, current, daysLeft, next }]
 */
export function seasonList(workouts, todayKey, max = 12) {
  const perSeason = new Map(); // id -> Set of day keys
  for (const w of workouts) {
    const k = dayOf(w);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || k > todayKey) continue;
    const id = seasonOf(k).id;
    if (!perSeason.has(id)) perSeason.set(id, new Set());
    perSeason.get(id).add(k);
  }
  const cur = seasonOf(todayKey);
  const out = [];
  let y = cur.year, q = cur.q;
  const first = [...perSeason.keys()].sort()[0] ?? cur.id;
  for (let i = 0; i < max; i++) {
    const id = `${y}-${q}`;
    if (id < first && i > 0) break;
    const s = i === 0 ? cur : seasonOf(`${y}-${pad(q * 3)}-01`);
    const days = perSeason.get(id)?.size ?? 0;
    out.push({ id, year: y, q, days, medal: medalFor(days), current: i === 0, daysLeft: i === 0 ? diffDays(todayKey, s.endKey) : 0, next: nextMedal(days) });
    q -= 1; if (q === 0) { q = 4; y -= 1; }
  }
  return out;
}
