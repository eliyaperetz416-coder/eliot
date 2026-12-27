// Bar or handle per exercise: the CHOICE was removed (Elia 2026-12-27, OUR DESIGN). Nothing on screen reads or writes it any more.
// This file stays for the sets already logged with a bar (and for phones on an older version): `entry.bar` is kept as it is, those sets
// keep their rating (the hex and safety bar thresholds below) and their record marks. No data is rewritten and no rank moves.

/** kind: 'cable' = an attachment on a cable machine, 'free' = a barbell. std = the standard bar of its kind (stored as "no bar"). */
export const BARS = Object.freeze([
  // cable attachments
  { id: 'cb-rope', kind: 'cable' },
  { id: 'cb-straight', kind: 'cable' },
  { id: 'cb-ez', kind: 'cable' },
  { id: 'cb-v', kind: 'cable' },
  { id: 'cb-single', kind: 'cable' },
  { id: 'cb-wide', kind: 'cable' },
  { id: 'cb-neutral', kind: 'cable' },
  { id: 'cb-vtri', kind: 'cable' },
  { id: 'cb-multi', kind: 'cable' },
  { id: 'cb-ankle', kind: 'cable' },
  // free-weight bars
  { id: 'fw-olympic', kind: 'free', std: true },
  { id: 'fw-ez', kind: 'free' },
  { id: 'fw-hex', kind: 'free' },
  { id: 'fw-swiss', kind: 'free' },
  { id: 'fw-safety', kind: 'free' },
  { id: 'fw-cambered', kind: 'free' },
  { id: 'fw-duffalo', kind: 'free' },
]);

const BAR_BY_ID = new Map(BARS.map((b) => [b.id, b]));
export const barById = (id) => (typeof id === 'string' ? BAR_BY_ID.get(id) ?? null : null);

/** Which bars suit which exercise family (the `family` field of the exercise). Only what fits is offered, so a choice is never silly. */
const CABLE = {
  pulldown: ['cb-wide', 'cb-neutral', 'cb-v', 'cb-straight', 'cb-multi'],
  'straight-arm': ['cb-straight', 'cb-v'],
  'row-cable': ['cb-v', 'cb-wide', 'cb-neutral', 'cb-straight', 'cb-multi', 'cb-rope'],
  'chest-cable-press': ['cb-single', 'cb-v', 'cb-multi'],
  'fly-cable': ['cb-single', 'cb-multi'],
  'cable-press-shoulder': ['cb-single', 'cb-v', 'cb-multi', 'cb-straight'],
  'front-raise': ['cb-rope', 'cb-straight', 'cb-ez', 'cb-single'],
  'rear-delt-cable': ['cb-rope', 'cb-single', 'cb-v'],
  'face-pull': ['cb-rope', 'cb-v', 'cb-multi'],
  'upright-row': ['cb-straight', 'cb-ez', 'cb-rope'],
  'shrug-bb': ['cb-straight', 'cb-ez', 'cb-v', 'cb-multi'],
  'curl-cable': ['cb-straight', 'cb-ez', 'cb-rope', 'cb-single', 'cb-v'],
  pushdown: ['cb-straight', 'cb-ez', 'cb-rope', 'cb-vtri', 'cb-single'],
  overhead: ['cb-rope', 'cb-straight', 'cb-ez', 'cb-vtri'],
  skull: ['cb-rope', 'cb-ez', 'cb-straight', 'cb-vtri'],
  'cable-glute': ['cb-ankle'],
  'pull-through': ['cb-rope', 'cb-straight', 'cb-v'],
  'cable-crunch': ['cb-rope', 'cb-straight', 'cb-v'],
  'wrist-cable': ['cb-straight', 'cb-ez'],
};
const FREE = {
  'bench-flat': ['fw-swiss', 'fw-cambered', 'fw-duffalo'],
  'bench-incline': ['fw-swiss', 'fw-duffalo'],
  'close-grip': ['fw-swiss', 'fw-ez', 'fw-duffalo'],
  deadlift: ['fw-hex'],
  'rack-pull': ['fw-hex'],
  rdl: ['fw-hex'],
  'row-barbell': ['fw-hex', 'fw-swiss'],
  'shrug-bb': ['fw-hex', 'fw-swiss'],
  ohp: ['fw-swiss', 'fw-duffalo'],
  'curl-bb': ['fw-ez', 'fw-swiss'],
  skull: ['fw-ez', 'fw-swiss'],
  overhead: ['fw-ez', 'fw-swiss'],
  'upright-row': ['fw-ez'],
  squat: ['fw-safety', 'fw-cambered', 'fw-hex'],
  'front-squat': ['fw-safety', 'fw-cambered'],
  'lunge-bb': ['fw-safety', 'fw-hex'],
  'good-morning': ['fw-safety', 'fw-cambered'],
  'calf-standing': ['fw-safety', 'fw-hex'],
  'hip-thrust': ['fw-hex'],
};
// A bar or handle already named in the exercise ("Rope Straight-Arm Pulldown", "EZ-Bar Curl", "T-Bar Row", "One-Arm ...") is not a choice.
const NAMED = /\b(rope|v-bar|ez|t-bar|one[- ]arm|single|handle|hex|trap[- ]bar|smith|sumo|dumbbell|zercher|jefferson|hanging|sissy|guillotine|neck press|overhead squat)\b/i;

/** The bars that fit an exercise. [] = none. Used to check a stored value. */
export function barsFor(ex) {
  if (!ex || typeof ex !== 'object' || ex.type !== 'weight' || ex.ranked === false) return [];
  if (NAMED.test(String(ex.nameEn ?? ''))) return [];
  const fam = ex.family;
  if (typeof fam !== 'string') return [];
  let ids;
  if (ex.equipment === 'cable') ids = Object.hasOwn(CABLE, fam) ? CABLE[fam] : null;
  else if (ex.equipment === 'barbell') ids = Object.hasOwn(FREE, fam) ? FREE[fam] : null;
  if (!ids) return [];
  const list = ids.map(barById).filter(Boolean);
  if (ex.equipment === 'barbell') list.unshift(barById('fw-olympic')); // the standard one, stored as "no bar"
  return list;
}

/**
 * The rating threshold per bar (OUR DESIGN, Elia 2026-12-22): only where published numbers exist; every other bar keeps the exercise's own
 * threshold. A factor above 1 raises the weight needed for a rating (the bar lets people lift more), below 1 lowers it.
 * - Hex (trap) bar deadlift x1.07: 1RM +8% (245 -> 265 kg, 19 male powerlifters; Swinton et al., J Strength Cond Res 2011,
 *   https://pubmed.ncbi.nlm.nih.gov/21659894/) and +6% (183 -> 194 kg, 11 men; Lake et al., Sports 2017, https://pmc.ncbi.nlm.nih.gov/articles/PMC5969032).
 *   Mean weighted by group size = 7.3%, rounded to 7%. Not applied to other hex-bar lifts (no data).
 * - Safety squat bar, back squat x0.95: at 85% of each bar's own 1RM the load was 117.2 kg vs 123.2 kg, so 1RM about 5% lower
 *   (15 men; Johansson et al., J Strength Cond Res 2024, https://www.pubmed.gov/38595263/). Not applied to other lifts (no data).
 * - Swiss bar bench: no meaningful difference (90% 1RM load 58.8 vs 60.6 kg, p = .258; https://digitalcommons.wku.edu/ijesab/vol16/iss2/222), so x1.
 * - Cable attachments, EZ, cambered and duffalo bars: no published load comparison found, so x1.
 * The bar's family must match, so a hex-bar shrug or row is not changed.
 */
export const BAR_FACTORS = Object.freeze({
  'fw-hex': Object.freeze({ deadlift: 1.07 }),
  'fw-safety': Object.freeze({ squat: 0.95 }),
});
export function barFactor(ex, bar) {
  const f = ex && bar && Object.hasOwn(BAR_FACTORS, bar) && typeof ex.family === 'string' && Object.hasOwn(BAR_FACTORS[bar], ex.family) ? BAR_FACTORS[bar][ex.family] : 1;
  return f;
}
/** The exercise as it is rated on this bar: the same exercise with its threshold (R) scaled. Unchanged (same object) without a factor. */
export function ratedAs(ex, bar) {
  const f = barFactor(ex, bar);
  return f === 1 || !(ex.R > 0) ? ex : { ...ex, R: ex.R * f };
}

/** What to store for a pick: the bar id when it is a real, non-standard choice for this exercise, else null (= the standard bucket). */
export function cleanBar(ex, bar) {
  if (typeof bar !== 'string') return null;
  const b = barById(bar);
  if (!b || b.std) return null;
  return barsFor(ex).some((x) => x.id === bar) ? bar : null;
}

/** Key of one exercise-on-one-bar, for records. Without a bar it is the exercise id itself, so old data keeps its key. */
export const statKey = (exerciseId, bar) => (bar ? `${exerciseId}@${bar}` : exerciseId);

/** The bar of a workout entry as it counts (a made-up or wrong value counts as no bar). */
export const entryBar = (entry, ex) => cleanBar(ex, entry?.bar);
export const entryKey = (entry, ex) => statKey(entry.exerciseId, entryBar(entry, ex));
