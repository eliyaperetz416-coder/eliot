// Static data, fetched once and cached (also precached by the service worker).
import { cleanRenames } from '../core/backup.mjs';
let cache = null;
export async function loadData() {
  if (cache) return cache;
  const get = (p) => fetch(p).then((r) => r.json());
  const [ex, extra, cal, muscles, quests, shop, achievements, numbers, wods] = await Promise.all([get('src/data/exercises.json'), get('src/data/extra-exercises.json'), get('src/data/calibration.json'), get('src/data/muscles.json'), get('src/data/quests.json'), get('src/data/shop.json'), get('src/data/achievements.json'), get('src/data/numbers.json'), get('src/data/wods.json')]);
  const all = mergeExtras(ex.exercises, extra);
  // byId has no prototype, so an id from a crew plan or a backup like 'constructor' is simply not an exercise (v1.51.2)
  cache = { exercises: all, byId: Object.assign(Object.create(null), Object.fromEntries(all.map((e) => [e.id, e]))), families: cal.families, ratios: cal.ratios, muscles, quests, shop, achievements, numbers, wods };
  return cache;
}
/** Library additions (src/data/extra-exercises.json) and search aliases (gym slang for the same machine). */
export function mergeExtras(base, extra) {
  const have = new Set(base.map((e) => e.id));
  const all = [...base, ...(extra?.exercises ?? []).filter((e) => !have.has(e.id))];
  for (const e of all) { const a = extra?.aliases?.[e.id]; if (a) e.aliases = a; }
  return all;
}
export const data = () => cache;

/** Custom exercises live next to the library: same lists, same lookups. imageUrl is an object URL made from the stored photo. */
export function registerCustom(ex, imageUrl = '') {
  const d = cache;
  // Security nightly 2026-12-13 (OUR DESIGN): a custom exercise never replaces a library exercise, and its rating curve
  // always comes from the library exercise it "counts like", never from the stored record (which a cloud copy could carry).
  if (d.byId[ex.id] && !d.byId[ex.id].custom) return null;
  const rec = { ...ex, image: imageUrl, image2: '' };
  delete rec.R; delete rec.family; delete rec.bwFactor; delete rec.perHand;
  const like = ex.countsLike ? d.byId[ex.countsLike] : null;
  if (like && !like.custom && like.ranked) { rec.ranked = true; rec.R = like.R; rec.family = like.family; if (like.bwFactor) rec.bwFactor = like.bwFactor; if (like.perHand) rec.perHand = true; }
  else { rec.ranked = false; rec.countsLike = null; }
  applyName(rec);
  const i = d.exercises.findIndex((e) => e.id === ex.id);
  if (i >= 0) d.exercises[i] = rec; else d.exercises.push(rec);
  d.byId[ex.id] = rec;
  return rec;
}
export function unregisterCustom(id) {
  const d = cache;
  d.exercises = d.exercises.filter((e) => e.id !== id);
  delete d.byId[id];
}

/** Own names for exercises (OUR DESIGN): per language, kept next to the original so it can be reset. { id: { he?, en? } } */
export const renames = {};
function applyName(ex) {
  ex.origNameHe ??= ex.nameHe; ex.origNameEn ??= ex.nameEn;
  const r = renames[ex.id];
  ex.nameHe = (typeof r?.he === 'string' && r.he) || ex.origNameHe;
  ex.nameEn = (typeof r?.en === 'string' && r.en) || ex.origNameEn;
}
export function setRenames(obj) {
  for (const k of Object.keys(renames)) delete renames[k];
  Object.assign(renames, cleanRenames(obj)); // heals names already stored in a bad shape (OUR DESIGN, security 20.12)
  cache?.exercises.forEach(applyName);
}
/** name '' resets that language to the original name. Returns the new renames object. */
export function renameExercise(id, lang, name) {
  const r = { ...renames[id] };
  const v = String(name ?? '').trim().slice(0, 60);
  if (v) r[lang] = v; else delete r[lang];
  if (!r.he && !r.en) delete renames[id]; else renames[id] = r;
  if (cache?.byId[id]) applyName(cache.byId[id]);
  return { ...renames };
}
