// The morning reminder (OUR DESIGN, Elia 25.11, after a friend's example): every morning at the time you chose, a
// notification with what you planned for today ("Today: Legs. Let's go!"). The phone writes the seven messages (one per
// weekday, 0 = Sunday) next to its push address; the server only picks today's and sends it (supabase/migrations/017).
// Pure: the wording comes in through `t`, the names of the planned items through `textOf`.

export const MORNING_DEFAULT = '08:00';
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Your own words (v1.52, a friend's request): `custom` = { train, rest, none } each { title, body }; an empty field keeps the
 * app's text. In a training day's text, {workout} (or {אימון}) becomes today's plan. OUR DESIGN.
 */
export const CASES = Object.freeze(['train', 'rest', 'none']);
export const TITLE_MAX = 80, BODY_MAX = 160; // what the push sender keeps (supabase/functions/rest-push)
export const WORKOUT_TOKENS = Object.freeze({ he: '{אימון}', en: '{workout}' });
const fillWorkout = (s, what) => s.replace(/\{(?:workout|אימון)\}/g, what);
/** Keeps only real text, cut to what a notification can show. -> a clean { train, rest, none } or null when nothing is set. */
export function cleanCustom(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const k of CASES) {
    const c = raw[k]; if (!c || typeof c !== 'object') continue;
    const title = typeof c.title === 'string' ? c.title.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX) : '';
    const body = typeof c.body === 'string' ? c.body.replace(/\s+/g, ' ').trim().slice(0, BODY_MAX) : '';
    if (title || body) out[k] = { title, body };
  }
  return Object.keys(out).length ? out : null;
}

/** days = schedule.days ({ 0..6: [entry] }) -> 7 × { title, body } */
export function morningMessages(days, { textOf, t, custom = null }) {
  const own = cleanCustom(custom) ?? {};
  const msg = (k, what = '') => ({
    title: cut(own[k]?.title ? fillWorkout(own[k].title, what) : (k === 'train' ? t('morning.train.title', { what }) : t(`morning.${k}.title`)), TITLE_MAX),
    body: cut(own[k]?.body ? fillWorkout(own[k].body, what) : t(`morning.${k}.body`), BODY_MAX),
  });
  return Array.from({ length: 7 }, (_, wd) => {
    const list = days?.[wd] ?? days?.[String(wd)] ?? [];
    const doing = list.filter((e) => e.kind !== 'rest');
    if (doing.length) return msg('train', textOf(doing));
    return msg(list.length ? 'rest' : 'none');
  });
}

/** "HH:MM" -> minutes after midnight; anything odd -> 08:00. */
export function minuteOf(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? ''));
  const h = m ? Number(m[1]) : NaN, min = m ? Number(m[2]) : NaN;
  return h >= 0 && h < 24 && min >= 0 && min < 60 ? h * 60 + min : 480;
}
