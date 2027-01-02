// Wartime, OUR DESIGN (Elia 2.1.2027: "a screen that explains there are no workouts and nothing is broken, everything stays as usual").
// While a period is open (to: null) the app is closed on one screen, like "Updating.". The days of every period do not count
// against anything that runs out with time: the streak and its restore window, the fading rank bonus, uncollected quests.
//
// SWITCH ON:  add { from: 'YYYY-MM-DD', to: null }.
// SWITCH OFF: write the last day in `to`. NEVER delete a period that went live: its days would start counting again.
export const WAR_PERIODS = Object.freeze([{ from: '2027-01-02', to: null }]); // live since 2.1.2027 (v1.62.1), approved by Elia

/** The national emergency portal of the Home Front Command. */
export const WAR_SITE = 'https://www.oref.org.il/';

const KEY = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (key) => { const [y, m, d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };

let periods = WAR_PERIODS;
/** For tests only: pretend other periods (no argument puts the real ones back). */
export const setWarPeriods = (list = WAR_PERIODS) => { periods = list; };
const valid = () => periods.filter((p) => p && KEY.test(p.from) && (p.to === null || (KEY.test(p.to) && p.to >= p.from)));

/** Is the app closed for wartime right now? */
export const warOn = () => valid().some((p) => p.to === null);

/** How many wartime days are in (a, b]: after the day a, up to and including the day b. */
export function frozenBetween(a, b) {
  const lo = dayNumber(a) + 1, hi = dayNumber(b);
  const spans = valid().map((p) => [Math.max(lo, dayNumber(p.from)), Math.min(hi, p.to === null ? hi : dayNumber(p.to))])
    .filter(([x, y]) => x <= y).sort((p, q) => p[0] - q[0]);
  let days = 0, done = lo - 1;
  for (const [x, y] of spans) { if (y > done) { days += y - Math.max(x, done + 1) + 1; done = y; } }
  return days;
}

/** The periods as [startMs, endMs) in this phone's local time; an open one has no end. */
export function warIntervals() {
  const ms = (key, plus = 0) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d + plus).getTime(); };
  return valid().map((p) => [ms(p.from), p.to === null ? Infinity : ms(p.to, 1)]);
}
