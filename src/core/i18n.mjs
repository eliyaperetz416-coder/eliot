// Pure i18n: dictionaries per language, t(key, params) with plural rules. No DOM.
export const LANGS = ['he', 'en'];
export const DEFAULT_LANG = 'en';
export const DIR = { he: 'rtl', en: 'ltr' };

let dicts = {};
let lang = DEFAULT_LANG;
let rules = new Intl.PluralRules(lang);
/**
 * How the Hebrew text speaks to you (v1.53, a friend's request; OUR DESIGN): 'm' masculine, 'f' feminine (the 'he-f' dictionary holds
 * the feminine form of every line that differs), 'x' (prefer not to say) = half of those lines feminine, half masculine. The half is
 * fixed (always the same lines, so a screen never flips between visits) and spread over the app (ordered by a hash of the key).
 */
let gender = 'm';
let altFeminine = new Set();
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

export function setDictionaries(d) {
  dicts = d;
  const keys = Object.keys(d['he-f'] ?? {}).sort((a, b) => hash(a) - hash(b) || (a < b ? -1 : 1));
  altFeminine = new Set(keys.filter((_, i) => i % 2 === 1));
}
export function setGender(g) { gender = g === 'f' || g === 'x' ? g : 'm'; }
export const getGender = () => gender;
const feminine = (key) => gender === 'f' || (gender === 'x' && altFeminine.has(key));
export function getLanguage() { return lang; }
export function setLanguage(l) {
  if (!LANGS.includes(l)) throw new Error(`Unsupported language: ${l}`);
  lang = l;
  rules = new Intl.PluralRules(l);
}
export function detectLanguage(navLang = '') {
  return String(navLang).toLowerCase().startsWith('he') ? 'he' : 'en';
}

function format(str, params) {
  return str.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
}

/** t('key') | t('key', {n: 3}). Plural entries are objects {one, two?, other}, chosen by params.n. */
export function t(key, params = {}) {
  let v = lang === 'he' && feminine(key) ? dicts['he-f']?.[key] : undefined;
  if (v === undefined) v = dicts[lang]?.[key];
  if (v === undefined) v = dicts[DEFAULT_LANG]?.[key];
  if (v === undefined) return key;
  if (typeof v === 'object') {
    const cat = rules.select(Number(params.n ?? 0));
    v = v[cat] ?? v.other ?? key;
  }
  return format(v, params);
}
