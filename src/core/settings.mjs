// Settings schema + migrations. Pure; storage lives in src/ui/storage.js.
import { cleanPauses } from './pause.mjs';
export const SETTINGS_VERSION = 3;
export const DEFAULT_SETTINGS = Object.freeze({
  schemaVersion: SETTINGS_VERSION,
  lang: null,            // null = detect from the device on first run
  theme: 'dark',         // 'dark' | 'marble' | 'midnight' (07.12) (OUR DESIGN, v3: replaces the accent-by-rank choice)
  rankAccent: false,      // OUR DESIGN (design thread): true = the accent follows your current rank's colour; false = fixed (theme or shop colour)
  reducedMotion: false,
  dumbbellTotal: false,    // OUR DESIGN: type the total of both dumbbells (stored per hand); off = type one dumbbell
  sharePlan: false,        // OUR DESIGN: show your weekly plan to your crew (off until you switch it on)
  gymBusy: 'normal',       // OUR DESIGN (03.12): how busy your gym is, for the workout length estimate: 'quiet' | 'normal' | 'busy'
  weeklyGoal: 3,           // OUR DESIGN: training days per week you aim for; each week you reach it adds rank points
  autoRoutineWeight: true, // raise the planned weight of a saved workout when you lift more
  restSound: true,         // OUR DESIGN (accounts): end-of-rest sound
  restVibrate: true,       // end-of-rest vibration (Android)
  restPush: true,          // end-of-rest notification when the phone is locked
  morningReminder: true,   // OUR DESIGN (25.11): a morning notification with today's plan
  morningTime: '08:00',    // when it comes (the phone's own time zone)
  morningCustom: null,     // v1.52: your own words for the morning reminder ({ train, rest, none } × { title, body }); null = the app's
  // OUR DESIGN (Elia 15.12, "simple mode", he picks what to hide): true = shown. Each game part can be hidden on its own;
  // hiding changes only what is drawn, never what is earned or saved. Ranks and the workout screen always stay.
  showDrachmas: true,      // the drachma count on Today and Profile, the Shop tile, drachmas in the workout summary
  showQuests: true,        // the daily quests button on Today
  showStreak: true,        // the streak flame on Today and Profile
  showLevel: true,         // the level ring, the level on Profile, the Achievements tile, XP in the workout summary
  stretchAfter: false,     // OUR DESIGN (Elia 15.12, "whoever chooses it"): a short stretching routine after a workout (off until switched on)
  pauses: [],              // OUR DESIGN (Elia's improvements doc 4.3): pause mode, [{ from, to }] days (up to 14, twice a calendar year); the rank bonus does not fade inside them
  lastExportAt: null,
  reminderSnoozedUntil: null, // export reminder hidden until this time
});

/** The game parts that can be hidden (Settings > Keep it simple). */
export const GAME_PARTS = Object.freeze(['showDrachmas', 'showQuests', 'showStreak', 'showLevel']);

const migrations = {
  // 0 -> 1: pre-versioned objects get defaults filled in.
  0: (s) => ({ ...DEFAULT_SETTINGS, ...s, schemaVersion: 1 }),
  // 1 -> 2: one steady accent colour (OUR DESIGN); rank colours stay available in Settings.
  1: (s) => ({ ...s, accentMode: 'fixed', schemaVersion: 2 }),
  // 2 -> 3: the redesign. Colour themes (dark / marble) replace the accent-by-rank choice.
  2: (s) => { const { accentMode, ...rest } = s; return { ...rest, theme: 'dark', schemaVersion: 3 }; },
};

export function migrateSettings(raw) {
  let s = raw && typeof raw === 'object' ? { ...raw } : {};
  let v = Number.isInteger(s.schemaVersion) ? s.schemaVersion : 0;
  while (v < SETTINGS_VERSION) {
    s = migrations[v](s);
    v = s.schemaVersion;
  }
  // Security round 2026-12-08 (OUR DESIGN): a language the app does not have (bad backup or bad saved value) is dropped,
  // so the app uses the phone's language instead of failing to open on every start.
  if (s.lang != null && !['he', 'en'].includes(s.lang)) { s = { ...s }; delete s.lang; }
  // Only true / false are kept for the four "show" switches (a bad backup cannot put anything else there).
  for (const k of [...GAME_PARTS, 'stretchAfter']) if (typeof s[k] !== 'boolean') { s = { ...s }; delete s[k]; }
  // updatePush: true / false once the person answered; missing = never asked
  if (typeof s.updatePush !== 'boolean') { s = { ...s }; delete s.updatePush; }
  // Security nightly 2026-12-22 (OUR DESIGN): the backup-reminder times are kept only as real times (0 .. now + 1 day), else null
  const okTime = (v, ahead) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= Date.now() + ahead ? v : null);
  // (a snooze is set 7 days ahead, so it may be up to 31 days in the future; the last backup at most 1 day)
  s = { ...s, lastExportAt: okTime(s.lastExportAt, 86400000), reminderSnoozedUntil: okTime(s.reminderSnoozedUntil, 31 * 86400000) };
  s = { ...s, pauses: cleanPauses(s.pauses) }; // a bad or changed backup cannot add days
  return { ...DEFAULT_SETTINGS, ...s };
}

// A phone notification when a new version of the app is out (OUR DESIGN, Elia 24.12): only for those who said yes.
/** Ask the one-time question? Only signed in, with notifications already allowed and on, never answered, and nothing else going on. */
export function shouldAskUpdatePush({ signedIn, permission, choice, kinds, busy }) {
  return !!signedIn && permission === 'granted' && typeof choice !== 'boolean' && Object.values(kinds).some(Boolean) && !busy;
}
/** What the server keeps: the language to write the message in, or null (no message). */
export const updatePushLang = (choice, lang) => (choice === true ? (lang === 'he' ? 'he' : 'en') : null);
