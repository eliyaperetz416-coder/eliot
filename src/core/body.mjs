// Progress photos and body measurements (OUR DESIGN, Elia 15.12). Pure helpers. The entries and the photos live on THIS phone only:
// not in the backup file, not in the account copy, not sent anywhere; resetting or deleting the account clears them.
export const MEASURES = Object.freeze(['chest', 'waist', 'hips', 'arm', 'thigh']); // centimetres
export const MEASURE_MIN = 20, MEASURE_MAX = 250;
export const MAX_ENTRIES = 60;
export const EMPTY_BODY = Object.freeze({ entries: [] });

const KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const validKey = (k) => typeof k === 'string' && KEY_RE.test(k) && !Number.isNaN(Date.parse(`${k}T00:00:00Z`)) && new Date(`${k}T00:00:00Z`).toISOString().slice(0, 10) === k;
const validId = (id) => typeof id === 'string' && /^[a-z0-9-]{1,40}$/.test(id);

/** A number of centimetres, rounded to 0.1, or null when it is not a sensible body measurement. */
export function cleanMeasure(v) {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < MEASURE_MIN || n > MEASURE_MAX) return null;
  return Math.round(n * 10) / 10;
}

/** One entry { id, dateKey, photo: boolean, m: { chest?, waist?, ... } } or null. It needs a photo or at least one measure. */
export function cleanEntry(raw) {
  if (!raw || typeof raw !== 'object' || !validId(raw.id) || !validKey(raw.dateKey)) return null;
  const m = {};
  for (const k of MEASURES) { const v = cleanMeasure(raw.m?.[k]); if (v != null) m[k] = v; }
  const photo = raw.photo === true;
  if (!photo && !Object.keys(m).length) return null;
  return { id: raw.id, dateKey: raw.dateKey, photo, m };
}

/** The saved body object -> { entries } cleaned, newest day first (same day: the later one first), at most MAX_ENTRIES. */
export function cleanBody(raw) {
  const list = Array.isArray(raw?.entries) ? raw.entries : [];
  const seen = new Set(), out = [];
  list.forEach((r, i) => { const e = cleanEntry(r); if (e && !seen.has(e.id)) { seen.add(e.id); out.push({ ...e, _i: i }); } });
  out.sort((a, b) => (a.dateKey < b.dateKey ? 1 : a.dateKey > b.dateKey ? -1 : b._i - a._i));
  return { entries: out.slice(0, MAX_ENTRIES).map(({ _i, ...e }) => e) };
}

export function addEntry(body, entry) {
  const e = cleanEntry(entry);
  if (!e) return body;
  return cleanBody({ entries: [e, ...body.entries.filter((x) => x.id !== e.id)] });
}
export const removeEntry = (body, id) => ({ entries: body.entries.filter((e) => e.id !== id) });

/** Entries that dropped out of the list because of MAX_ENTRIES (so their photos can be deleted too). */
export function droppedIds(before, after) {
  const keep = new Set(after.entries.map((e) => e.id));
  return before.entries.filter((e) => !keep.has(e.id)).map((e) => e.id);
}

/** For one entry: the change of each of its measures against the next older entry that has the same measure. -> { chest: -1.5, ... } */
export function deltas(body, entry) {
  const i = body.entries.findIndex((e) => e.id === entry.id);
  const out = {};
  for (const k of Object.keys(entry.m)) {
    const prev = body.entries.slice(i + 1).find((e) => e.m[k] != null);
    if (prev) out[k] = Math.round((entry.m[k] - prev.m[k]) * 10) / 10;
  }
  return out;
}

/** The oldest and the newest entry that have a photo, when there are two or more: { before, after } or null. */
export function comparePair(body) {
  const withPhoto = body.entries.filter((e) => e.photo);
  return withPhoto.length >= 2 ? { before: withPhoto[withPhoto.length - 1], after: withPhoto[0] } : null;
}

export const newId = () => `b${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
