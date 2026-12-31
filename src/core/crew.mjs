// The crew (friends group): what is shared, how the board is sorted, error names. Pure. The server part lives in src/ui/crew-api.js.
import { tierFor } from './ranks.mjs';
import { levelFromXp } from './game.mjs';
import { dayNumber } from './streak.mjs';

export const MAX_MEMBERS = 20;
export const MAX_MESSAGE = 280;
export const SORTS = ['rating', 'level', 'week', 'streak'];

/** Monday of the local week containing dateKey, as a dateKey. */
export function weekStart(dateKey) {
  const n = dayNumber(dateKey);
  const dow = (n + 3) % 7; // dayNumber 0 = 1970-01-01, a Thursday; Monday = 0
  const d = new Date((n - dow) * 86400000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/**
 * What a member shares with the crew. Only rank, level, streak and volume numbers. Never bodyweight, never workouts or sets.
 * overall: { pending, rating }, game: the game state, streakNow: current streak (days).
 */
export function statsFromState({ workouts, overall, game, streakNow, todayKey, nameOf = null }) {
  const wk = weekStart(todayKey);
  const month = todayKey.slice(0, 7);
  const dayOf = (w) => w.dateKey ?? '';
  const stats = {
    level: levelFromXp(game.xp).level,
    streak: streakNow,
    workouts: workouts.length,
    weekVolume: workouts.filter((w) => dayOf(w) >= wk && dayOf(w) <= todayKey).reduce((n, w) => n + (w.stats?.volume ?? 0), 0),
    monthWorkouts: workouts.filter((w) => dayOf(w).startsWith(month)).length,
  };
  const recent = recentSets(workouts, nameOf);
  if (recent.length) stats.recent = recent;
  if (!overall.pending && overall.rating > 0) {
    const t = tierFor(overall.rating);
    stats.rating = overall.rating;
    stats.tier = t.tier;
    if (t.division) stats.division = t.division;
  }
  return stats;
}

/**
 * OUR DESIGN. The heaviest working set of each exercise in your last few workouts (up to 8). Only the crew leader can read it
 * (not in the leaderboard data), so he can judge a gift or a punishment. nameOf(exerciseId) is used for the name (custom exercises have none on his phone).
 */
export function recentSets(workouts, nameOf = null, max = 8) {
  const out = [];
  const sorted = [...workouts].sort((a, b) => (b.endedMs ?? b.startedMs ?? 0) - (a.endedMs ?? a.startedMs ?? 0)).slice(0, 5);
  for (const w of sorted) {
    for (const e of w.entries ?? []) {
      let best = null;
      for (const s of e.sets ?? []) if (s.done && s.type !== 'warmup' && Number(s.weight) > 0 && Number(s.reps) > 0 && (!best || s.weight > best.weight)) best = s;
      if (best && out.length < max) out.push({ e: String(e.exerciseId), n: nameOf ? String(nameOf(e.exerciseId) ?? '') : '', w: Number(best.weight), r: Number(best.reps), d: w.dateKey ?? '' });
    }
  }
  return out;
}

/** A short summary of a member's history rows (oldest first) for the leader: workouts and rating change over the last `days` days. */
export function reviewSummary(history, days = 14) {
  const rows = (history ?? []).filter((r) => r && r.day);
  if (!rows.length) return null;
  const last = rows[rows.length - 1];
  const cutoff = dayNumber(last.day) - days;
  const base = [...rows].reverse().find((r) => dayNumber(r.day) <= cutoff) ?? rows[0];
  return { days: Math.max(1, dayNumber(last.day) - dayNumber(base.day)), workouts: Math.max(0, (last.workouts ?? 0) - (base.workouts ?? 0)), rating: (last.rating ?? 0) - (base.rating ?? base.rating ?? 0), week: last.week ?? 0, streak: last.streak ?? 0, points: rows.length };
}

const VALUE = { rating: (s) => s.rating ?? -1, level: (s) => s.level ?? -1, week: (s) => s.weekVolume ?? -1, streak: (s) => s.streak ?? -1 };

/**
 * The leader's rating adjustment (minus is a penalty, plus is a prize, no limit) applies to the crew leaderboard only; the member's own rank on their phone is untouched.
 * Returns the member with the shown rating and tier, and `rawRating` / `adjust` so the screen can say what was changed. A suspended member sorts last.
 */
export function applyAdjust(m) {
  const adjust = Math.min(100000, Math.max(-100000, Number(m.adjust) || 0));
  const s = m.stats ?? {};
  if (!adjust || s.rating == null) return { ...m, adjust, rawRating: s.rating ?? null, suspended: !!m.suspended_until };
  const rating = Math.max(1, s.rating + adjust);
  const t = tierFor(rating);
  return { ...m, adjust, rawRating: s.rating, suspended: !!m.suspended_until, stats: { ...s, rating, tier: t.tier, ...(t.division ? { division: t.division } : { division: undefined }) } };
}

/** Best first. Members who have not shared numbers yet go last. Ties: higher level, then nickname. */
export function sortBoard(members, by = 'rating') {
  const val = VALUE[by] ?? VALUE.rating;
  return [...members].sort((a, b) => {
    if (!!a.suspended !== !!b.suspended) return a.suspended ? 1 : -1; // a suspended member goes to the bottom
    const d = val(b.stats ?? {}) - val(a.stats ?? {});
    if (d) return d;
    const l = (b.stats?.level ?? 0) - (a.stats?.level ?? 0);
    return l || a.nickname.localeCompare(b.nickname);
  });
}

/**
 * The weekly challenge (OUR DESIGN, Elia 15.12): who has lifted the most volume since Monday. Only members who shared their numbers THIS
 * week count (an old number from last week must not win), suspended members do not, and it needs at least two people in the race.
 * -> { id, nickname, volume, daysLeft (this week's Sunday counts), racers } or null.
 */
export function weeklyLeader(members, todayKey) {
  const wk = weekStart(todayKey);
  const racers = (members ?? []).filter((m) => m && !m.suspended_until && Number(m.stats?.weekVolume) > 0 && String(m.stats_updated_at ?? '').slice(0, 10) >= wk);
  if (racers.length < 2) return null;
  const top = sortBoard(racers.map((m) => ({ ...m, suspended: false })), 'week')[0];
  const end = new Date((dayNumber(wk) + 6) * 86400000).toISOString().slice(0, 10);
  return { id: top.id, nickname: top.nickname, volume: Math.round(top.stats.weekVolume), daysLeft: dayNumber(end) - dayNumber(todayKey) + 1, racers: racers.length };
}

/**
 * OUR DESIGN (Elia 22.12, "crown + list of winners"): the server keeps each finished week's winner (migration 052, the last 8 weeks).
 * Whatever it sends is cleaned here: at most 8 rows, a real Monday date, a short name, a sane volume. Anything else is dropped.
 */
export function cleanWinners(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const w of list.slice(0, 8)) {
    const week = String(w?.week ?? '');
    const volume = Math.round(Number(w?.volume));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || weekStart(week) !== week || !(volume > 0 && volume <= 500000) || typeof w?.id !== 'string') continue;
    const nickname = validNick(safeText(w.nickname, 24));
    if (nickname) out.push({ week, id: w.id.slice(0, 64), nickname, volume });
  }
  return out;
}

/** The winner of the week that just ended (the crown shows for the whole week after it), or null. */
export function lastWinner(winners, todayKey) {
  const prev = new Date((dayNumber(weekStart(todayKey)) - 7) * 86400000).toISOString().slice(0, 10);
  return (winners ?? []).find((w) => w.week === prev) ?? null;
}

/** How many whole days a member has gone without sharing new numbers (their app sends them whenever it opens). 0 under IDLE_DAYS, or when unknown. */
export const IDLE_DAYS = 7;
export function idleDays(member, todayKey) {
  const at = String(member?.stats_updated_at ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(at) || !/^\d{4}-\d{2}-\d{2}$/.test(String(todayKey))) return 0;
  const n = dayNumber(todayKey) - dayNumber(at);
  return Number.isFinite(n) && n >= IDLE_DAYS ? n : 0;
}

/** Server error text -> i18n key suffix. */
export function errorKey(err) {
  const m = String(err?.message ?? err ?? '');
  for (const k of ['nick_taken', 'no_group', 'group_full', 'already_member', 'not_member', 'too_fast', 'bad_nick', 'bad_name', 'server_full', 'empty', 'not_leader', 'bad_target', 'suspended', 'not_owner', 'return_limit']) if (m.includes(k)) return k;
  if (m === 'offline' || /Failed to fetch|NetworkError|Load failed|aborted/i.test(m)) return 'offline';
  return 'generic';
}

export const normalizeCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); // old crews have 6 characters, new and regenerated codes 8
export const validNick = (s) => { const n = String(s ?? '').trim().replace(/\s+/g, ' '); return n.length >= 1 && n.length <= 24 ? n : null; };

/** Unread = messages from other people newer than the last one you saw. */
export function unreadCount(messages, lastSeenId, myMemberId) {
  return messages.filter((m) => m.id > (lastSeenId ?? 0) && m.member_id !== myMemberId && m.kind !== 'system').length;
}

export function inviteText({ name, code, url }, lang) {
  // OUR DESIGN (security 12.12): the crew name is one plain line here, so a name with line breaks or
  // direction characters cannot add its own lines (such as a fake link) to the message a member sends.
  name = oneLine(name);
  return lang === 'he'
    ? `מצטרפים אליי לקבוצה "${name}" ב-Demigod?\nפותחים ${url} ובוחרים "הצטרף לקבוצה".\nקוד: ${code}`
    : `Join my crew "${name}" on Demigod.\nOpen ${url} and choose "Join a crew".\nCode: ${code}`;
}

/**
 * Removes control, invisible and direction characters and folds every run of spaces/line breaks into one space.
 * OUR DESIGN (security 25.12): U+200D and U+FE0F stay only inside an emoji (🏋️‍♂️ 👨‍👩‍👧 ❤️ 1️⃣), as in migration 053.
 */
export function oneLine(s) {
  return String(s ?? '')
    .replace(/[\t\n\v\f\r\u0085\u2028\u2029]/g, ' ')
    .replace(/(?<!\p{Extended_Pictographic}|[#*0-9](?=\ufe0f\u20e3))\ufe0f/gu, '')
    .replace(/(?<![\p{Extended_Pictographic}\u{1f3fb}-\u{1f3ff}]\ufe0f?)\u200d|\u200d(?!\p{Extended_Pictographic})/gu, '')
    .replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u206f\u3164\ufeff\uffa0\ufff9-\ufffb]/g, '')
    .replace(/\s+/g, ' ').trim();
}

/**
 * Security nightly 2026-12-15 (OUR DESIGN): text cut to `max` characters by whole characters (never half an emoji) with lone
 * surrogate halves removed, so it always travels as valid JSON. A lone half in a plan name made every plan save fail (jsonb refuses it).
 */
export function safeText(s, max) {
  const clean = String(s ?? '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');
  return [...clean].slice(0, max).join('');
}

/** The push key arrives as base64url text; the browser wants bytes. */
export function base64UrlToBytes(s) {
  const b = String(s).replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(String(s).length / 4) * 4, '=');
  return Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
}

/* ---------- sharing your weekly plan (opt-in; OUR DESIGN) ---------- */
const DAYKEY = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (key, n) => { const [y, m, d] = key.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`; };
/** The 7 date keys of the Sunday-first week containing todayKey; index = weekday (0 = Sunday). */
export const sundayWeek = (todayKey) => { const [y, m, d] = todayKey.split('-').map(Number); const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return Array.from({ length: 7 }, (_, i) => addDays(todayKey, i - dow)); };

/**
 * What a friend sees: for each weekday the kind and a short name, plus which days of this week you trained.
 * Names are only what you typed yourself (a saved workout's name, an activity name) or a code like 'basketball'.
 * Never exercises, sets, weights or bodyweight.
 */
export function planPayload({ schedule, routines, workouts, todayKey, planNext = null, isShareable = () => true }) {
  // exercises of a workout, as { e: library id, s: sets, a: min reps, b: max reps }; never weights; your own custom exercises are left out
  const list = (entries) => (entries ?? []).filter((x) => isShareable(x.exerciseId)).slice(0, 20).map((x) => ({ e: x.exerciseId, s: x.sets, a: x.repsMin, b: x.repsMax }));
  const days = {};
  for (const [d, items] of Object.entries(schedule?.days ?? {})) {
    days[d] = items.map((e) => {
      if (e.kind === 'rest') return { k: 'rest' };
      if (e.kind === 'activity') return { k: 'activity', n: safeText(e.label || e.type, 60) };
      if (e.kind === 'wod') return { k: 'activity', n: safeText(e.name || e.ref, 60) }; // shown to friends like an activity: the workout's name only
      const r = routines.find((x) => x.id === e.ref);
      const x = e.ref === 'plan' ? list(planNext) : list(r?.entries);
      return { k: 'workout', n: safeText(r?.name, 60), ...(x.length ? { x } : {}) };
    });
  }
  const week = sundayWeek(todayKey);
  const trained = week.filter((k) => workouts.some((w) => w.dateKey === k) || Object.keys(schedule?.done ?? {}).some((x) => x === k || x.startsWith(`${k}|`)));
  return { days, trained };
}

/** Rows for a friend's plan: [{ weekday, key, items: [{ kind, name }], trained }] for the 7 days, or null when they share nothing. A day holds up to 4 items (older plans had one). OUR DESIGN (security 25.12): a friend's day name is shown without invisible or direction characters. */
export function planRows(plan, todayKey) {
  if (!plan || typeof plan !== 'object' || !plan.days) return null;
  const week = sundayWeek(todayKey);
  const trained = new Set((plan.trained ?? []).filter((k) => DAYKEY.test(k)));
  return week.map((key, weekday) => {
    const raw = plan.days[weekday];
    const list = (Array.isArray(raw) ? raw : raw ? [raw] : []).slice(0, 4);
    const items = list.filter((e) => e && ['workout', 'rest', 'activity'].includes(e.k)).map((e, i) => ({ kind: e.k, name: oneLine(e.n), detailKey: `${weekday}-${i}` }));
    return { weekday, key, items, trained: trained.has(key) };
  });
}
