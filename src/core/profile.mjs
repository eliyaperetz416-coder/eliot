// Profile + onboarding validation. Pure.
export const PROFILE_VERSION = 1;
export const WEIGHT_MIN = 25, WEIGHT_MAX = 350, AGE_MIN = 10, AGE_MAX = 100;

export const parseNumber = (v) => {
  const n = Number(String(v ?? '').trim().replace(',', '.'));
  return String(v ?? '').trim() === '' || !Number.isFinite(n) ? null : n;
};

/**
 * "How do you identify?" (v1.53, replaces "which strength curve"; a friend's request; OUR DESIGN): 'm' man, 'f' woman, 'x' prefer not
 * to say. The rank calculations only know two curves, so `sex` stays 'm' | 'f': a woman uses the women's curve, everyone else the
 * men's. `identity` also sets how the Hebrew text speaks to you (src/core/i18n.mjs).
 */
export const IDENTITIES = Object.freeze(['m', 'f', 'x']);
export const sexOf = (identity) => (identity === 'f' ? 'f' : 'm');
/** A profile from before v1.53 has only `sex`: its identity is that. */
export const identityOf = (p) => (IDENTITIES.includes(p?.identity) ? p.identity : p?.sex === 'f' ? 'f' : 'm');

/** Returns { ok, errors: {name?, sex?, weight?, age?}, value } . Age is optional and is NOT used in any calculation.
 *  `identity` (or, from older callers, `sex`) is 'm' | 'f' | 'x'; value carries both identity and the curve's sex. */
export function validateProfile({ name, sex, identity, weight, age }) {
  const errors = {};
  const n = String(name ?? '').trim();
  if (!n) errors.name = 'name';
  const id = identity ?? sex;
  if (!IDENTITIES.includes(id)) errors.sex = 'sex';
  const w = parseNumber(weight);
  if (w == null || w < WEIGHT_MIN || w > WEIGHT_MAX) errors.weight = 'weight';
  const a = parseNumber(age);
  if (String(age ?? '').trim() !== '' && (a == null || !Number.isInteger(a) || a < AGE_MIN || a > AGE_MAX)) errors.age = 'age';
  return {
    ok: Object.keys(errors).length === 0, errors,
    value: { name: n.slice(0, 40), sex: IDENTITIES.includes(id) ? sexOf(id) : id, identity: id, weight: w == null ? null : Math.round(w * 10) / 10, age: a },
  };
}

export function makeProfile({ name, sex, identity, age, lang }, now = Date.now()) {
  const id = IDENTITIES.includes(identity) ? identity : sex === 'f' ? 'f' : 'm';
  return { id: 'me', name, sex: sexOf(id), identity: id, age: age ?? null, lang, createdAt: new Date(now).toISOString(), schemaVersion: PROFILE_VERSION };
}

export function bodyweightEntry(kg, now = Date.now()) {
  const d = new Date(now);
  const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { dateKeyTime: `${dateKey}T${String(now).padStart(14, '0')}`, dateKey, at: new Date(now).toISOString(), ms: now, kg };
}

/** Latest bodyweight (kg) from the log, or null. */
export const latestBodyweight = (log) => (log.length ? [...log].sort((a, b) => a.ms - b.ms)[log.length - 1].kg : null);
