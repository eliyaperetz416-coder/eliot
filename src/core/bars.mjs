// Bar or handle per exercise (OUR DESIGN, Elia 2026-12-22). Pure.
// An exercise entry in a workout can say which bar or handle was used (`entry.bar`, an id from BARS). Records, "last time" numbers and
// the PR flags are kept per bar. The overall rank is NOT changed by this file: it still reads one best rating per exercise.
// No bar chosen (`entry.bar` missing) = the exercise's own standard bar: every record saved before this feature stays there.
// For free-weight exercises the standard bar is the Olympic bar, so the Olympic bar is never stored (it is the "no bar" bucket).

/** kind: 'cable' = an attachment on a cable machine, 'free' = a barbell. std = the standard bar of its kind (stored as "no bar"). */
export const BARS = Object.freeze([
  // cable attachments
  { id: 'cb-rope', kind: 'cable', nameEn: 'Rope', nameHe: 'חבל' },
  { id: 'cb-straight', kind: 'cable', nameEn: 'Short straight bar', nameHe: 'מוט ישר קצר' },
  { id: 'cb-ez', kind: 'cable', nameEn: 'EZ bar (cable)', nameHe: 'מוט EZ (בכבל)' },
  { id: 'cb-v', kind: 'cable', nameEn: 'V handle', nameHe: 'ידית V' },
  { id: 'cb-single', kind: 'cable', nameEn: 'Single handle', nameHe: 'ידית יד אחת' },
  { id: 'cb-wide', kind: 'cable', nameEn: 'Wide pulley bar', nameHe: 'מוט פולי רחב' },
  { id: 'cb-neutral', kind: 'cable', nameEn: 'Neutral-grip pulley bar', nameHe: 'מוט פולי באחיזה ניטרלית' },
  { id: 'cb-vtri', kind: 'cable', nameEn: 'V triceps bar', nameHe: 'מוט V לפשיטת מרפקים' },
  { id: 'cb-multi', kind: 'cable', nameEn: 'Multi-grip handle', nameHe: 'ידית רב-אחיזה' },
  { id: 'cb-ankle', kind: 'cable', nameEn: 'Ankle strap', nameHe: 'רצועת קרסול' },
  // free-weight bars
  { id: 'fw-olympic', kind: 'free', std: true, nameEn: 'Olympic bar', nameHe: 'מוט אולימפי' },
  { id: 'fw-ez', kind: 'free', nameEn: 'EZ bar', nameHe: 'מוט EZ' },
  { id: 'fw-hex', kind: 'free', nameEn: 'Hex (trap) bar', nameHe: 'מוט משושה' },
  { id: 'fw-swiss', kind: 'free', nameEn: 'Swiss (multi-grip) bar', nameHe: 'מוט שוויצרי (רב-אחיזה)' },
  { id: 'fw-safety', kind: 'free', nameEn: 'Safety squat bar', nameHe: 'מוט בטיחות לסקוואט' },
  { id: 'fw-cambered', kind: 'free', nameEn: 'Cambered bar', nameHe: 'מוט קמור' },
  { id: 'fw-duffalo', kind: 'free', nameEn: 'Duffalo (bent) bar', nameHe: 'מוט דאפלו' },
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

/** The bars that fit an exercise, in the order the picker shows them. [] = no choice for this exercise. */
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
  if (ex.equipment === 'barbell') list.unshift(barById('fw-olympic')); // the standard one, shown first, stored as "no bar"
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

/** Name for a tag, '' for the standard bucket. */
export function barName(bar, lang = 'en') {
  const b = barById(bar);
  return b ? (lang === 'he' ? b.nameHe : b.nameEn) : '';
}

/** The bar you used the last time you did this exercise (a posted workout, newest first). null when none or the standard. */
export function lastBarOf(workouts, ex) {
  let best = null;
  for (const w of workouts) {
    for (const e of w.entries ?? []) {
      if (e.exerciseId !== ex.id || !(e.sets ?? []).some((s) => s.done)) continue;
      if (!best || w.startedMs > best.ms) best = { ms: w.startedMs, bar: entryBar(e, ex) };
    }
  }
  return best?.bar ?? null;
}

/** Best rating per exercise-and-bar: { statKey: { rating, oneRM, ... } }. Separate from `bests`, which the rank reads. */
export function barBestsFrom(workouts, byId, isWorking) {
  const bests = {};
  for (const w of workouts) for (const e of w.entries ?? []) {
    const ex = byId[e.exerciseId];
    if (!ex) continue;
    const key = entryKey(e, ex);
    for (const s of e.sets ?? []) {
      if (!isWorking(s) || !(s.rating > 0)) continue;
      const cur = bests[key];
      if (!cur || s.rating > cur.rating) bests[key] = { rating: s.rating, oneRM: s.oneRM, dateKey: w.dateKey, workoutId: w.id, weight: s.weight, reps: s.reps, bar: entryBar(e, ex) };
    }
  }
  return bests;
}

/**
 * A fresh draft: a bar already on an entry (from the saved workout) is checked against the exercise (a wrong one is dropped); an entry with no bar
 * at all takes the bar you used last time for that exercise (so rope stays rope). `bar: null` is a deliberate "standard bar" and is kept. Mutates and returns the workout.
 */
export function applyLastBars(w, workouts, byId) {
  for (const e of w.entries ?? []) {
    const ex = byId[e.exerciseId];
    if (!ex) continue;
    if (e.bar !== undefined) {
      if (e.bar === null || barsFor(ex).length === 0) { if (barsFor(ex).length === 0) delete e.bar; continue; }
      const clean = cleanBar(ex, e.bar);
      if (clean) e.bar = clean; else if (barById(e.bar)?.std) e.bar = null; else delete e.bar;
      if (e.bar !== undefined) continue;
    }
    if (barsFor(ex).length === 0) continue;
    const bar = lastBarOf(workouts, ex);
    if (bar) e.bar = bar;
  }
  return w;
}
