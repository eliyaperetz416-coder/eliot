// App state: profile, bodyweight log, posted workouts, draft, bests. Loaded once, persisted to IndexedDB.
import { dbAll, dbGet, dbPut, dbBatch, dbDelete } from './db.js';
import { DELETED_KEEP } from '../core/backup.mjs';
import { migrateWorkout, newestDraft, stripCoercers } from '../core/draft.mjs';
import { profileNameOk, routineOk, planOk, repairRoutine, repairPlan, repairFolder, customOk, folderOk, cleanRenames, cleanBases, repairWorkout } from '../core/backup.mjs';
import { autoClaimPast } from '../core/quests.mjs';
import { cleanNotes, withNote } from '../core/notes.mjs';
import { cleanGoals, withGoal, markReached, goalOf } from '../core/goals.mjs';
import { bestsFrom, ratingsOf, afterEdit, rankIndex } from '../core/post.mjs';
import { overallRating } from '../core/ranks.mjs';
import { rankBonus, setWeeklyGoal, setQuestClaims, setPauses } from '../core/bonus.mjs';
import { getSettings } from './storage.js';
import { cleanSchedule } from '../core/schedule.mjs';
import { latestBodyweight, bodyweightEntry } from '../core/profile.mjs';
import { data, registerCustom, unregisterCustom, setRenames, renameExercise } from './data.js';
import { markPlanDone } from '../core/generator.mjs';
import { newGame, migrateGame, evaluateAchievements, applyPost, healStreak } from '../core/gamestate.mjs';
import { dateKey, clampWorkout } from '../core/workout.mjs';

export const store = { profile: null, bwLog: [], workouts: [], draft: null, bests: {}, overall: { pending: true, remaining: 3, rating: 0 }, routines: [], folders: [], plans: [], custom: [], game: newGame(), requests: [], bases: {}, notes: {}, goals: {}, makeup: null, schedule: { days: {}, done: {} } };
/** The rating shown to the member (the crew leader's adjustment is gone, migration 016): the real one. */
export const shownOverall = () => store.overall;
export const todayKey = () => dateKey(Date.now());
let achievementListener = null;
export const onAchievements = (fn) => { achievementListener = fn; };
const listeners = new Set();
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => fn());

const LS_DRAFT = 'dg.draft';
const lsDraft = () => { try { return stripCoercers(JSON.parse(localStorage.getItem(LS_DRAFT))); } catch { return null; } };

export function recompute() {
  if (!data()) return; // the library is not loaded yet
  setWeeklyGoal(getSettings().weeklyGoal);
  setQuestClaims(store.game?.quests?.claimed);
  setPauses(getSettings().pauses);
  // Security nightly 2026-12-25 (OUR DESIGN): one bad workout never stops the app. If the sums throw, the workouts that throw are left out of them.
  const rate = (list) => { const bests = bestsFrom(list); const overall = overallRating(ratingsOf(bests), data().byId, rankBonus({ workouts: list, byId: data().byId, ratings: ratingsOf(bests) }).total); store.bests = bests; store.overall = overall; };
  try { rate(store.workouts); } catch (e) {
    console.warn('recompute: a workout was left out', e);
    try { rate(store.workouts.filter((w) => { try { rate([w]); return true; } catch { return false; } })); } catch { rate([]); }
  }
}

/** "My role model" is gone (redesign): a model saved by the old app, and its photo, are removed from the phone, so they
 *  never travel to the account again (the photo was of another person, and nothing in the app can show or delete it). */
async function purgeOldModel() {
  const old = await dbGet('kv', 'model').catch(() => null);
  if (!old) return;
  await dbBatch([...(old.photoBlobId ? [['delete', 'blobs', old.photoBlobId]] : []), ['delete', 'kv', 'model']]).catch(() => {});
}

const urls = new Map();
async function loadCustom() {
  // Security nightly 2026-12-13 (OUR DESIGN): a custom exercise with a broken shape is left out instead of crashing screens
  const all = await dbAll('custom').catch(() => []);
  const list = all.filter(customOk);
  for (const x of all) if (!customOk(x) && x && x.id != null) dbDelete('custom', x.id).catch(() => {}); // an invalid custom exercise is removed for good (it blocked every export and sync)
  store.custom = list;
  for (const ex of list) {
    let url = '';
    if (ex.imageBlobId) { const blob = await dbGet('blobs', ex.imageBlobId).catch(() => null); if (blob) { url = URL.createObjectURL(blob); urls.set(ex.id, url); } }
    registerCustom(ex, url);
  }
}

export async function initStore() {
  let [profile, bw, workouts, draftDb, routines, folders, plans, gameRaw] = await Promise.all([
    dbGet('profile', 'me').catch(() => null), dbAll('bodyweight').catch(() => []), dbAll('workouts').catch(() => []), dbGet('draft', 'current').catch(() => null),
    dbAll('routines').catch(() => []), dbAll('folders').catch(() => []), dbAll('plans').catch(() => []), dbGet('game', 'me').catch(() => null),
  ]);
  store.game = migrateGame(gameRaw);
  // Security nightly 2026-12-12 (OUR DESIGN): a broken saved workout or plan is dropped on load, so it cannot crash Today or Plans
  // (2026-12-18) one with only out-of-range numbers is repaired (clamped) and saved back; only a broken id/shape is dropped
  const broken = [], fixed = [];
  const keep = (k, list, ok, repair) => list.flatMap((x) => { if (ok(x)) return [x]; const f = repair(x); if (f) { fixed.push([k, f]); return [f]; } broken.push([k, x]); return []; });
  routines = keep('routines', routines, routineOk, repairRoutine); plans = keep('plans', plans, planOk, repairPlan);
  for (const [k, x] of fixed) dbPut(k, x).catch(() => {});
  // (2026-12-14) a folder without a text name gets an empty name, so its saved workouts stay visible
  const healedFolders = [];
  folders = folders.filter((f) => f && typeof f.id === 'string').map((f) => { if (folderOk(f)) return f; const g = repairFolder(f); healedFolders.push(g); return g; });
  // (2026-12-20, round 2) the heals are saved too, so the stored copy that is exported or synced is the healed one
  for (const f of healedFolders) dbPut('folders', f).catch(() => {});
  for (const [k, x] of broken) if (x && x.id != null) dbDelete(k, x.id).catch(() => {});
  store.routines = routines.sort((a, b) => a.createdMs - b.createdMs); store.folders = folders; store.plans = plans.sort((a, b) => a.createdMs - b.createdMs);
  await loadCustom();
  const rawRenames = await dbGet('kv', 'renames').catch(() => null);
  const renames = cleanRenames(rawRenames);
  if (rawRenames != null && JSON.stringify(renames) !== JSON.stringify(rawRenames)) dbPut('kv', renames, 'renames').catch(() => {});
  setRenames(renames);
  store.requests = (await dbGet('kv', 'requests').catch(() => null)) ?? [];
  const rawBases = await dbGet('kv', 'bases').catch(() => null);
  store.bases = cleanBases(rawBases);
  if (rawBases != null && JSON.stringify(store.bases) !== JSON.stringify(rawBases)) dbPut('kv', store.bases, 'bases').catch(() => {});
  store.notes = cleanNotes(await dbGet('kv', 'notes').catch(() => null));
  store.goals = cleanGoals(await dbGet('kv', 'goals').catch(() => null)); // phone only (OUR DESIGN, 21.12): not in the backup or the account copy
  store.makeup = (await dbGet('kv', 'makeup').catch(() => null)) ?? null;
  store.schedule = cleanSchedule(await dbGet('kv', 'schedule').catch(() => null));
  await purgeOldModel();
  if (profile && typeof profile === 'object' && (!profileNameOk(profile.name) || (typeof profile.name === 'string' && profile.name.length > 40))) {
    // Security nightly 2026-12-18/20 (OUR DESIGN): a profile name that is not text is healed, so the Profile screen always opens; the healed profile is saved too
    profile = { ...profile, name: String(typeof profile.name === 'string' ? profile.name : '').trim().slice(0, 40) };
    dbPut('profile', profile, 'me').catch(() => {});
  }
  store.profile = profile ?? null;
  store.bwLog = bw.filter((e) => e && (e.kg == null || Number.isFinite(e.kg))).sort((a, b) => a.ms - b.ms);
  // (nightly 2026-12-25, OUR DESIGN) a name / notes that is not sane text is repaired and saved back, so History opens and the account gets the healed copy
  const healedWorkouts = [];
  store.workouts = workouts.map(migrateWorkout).filter(Boolean).map((w) => { const g = repairWorkout(w); if (g !== w) healedWorkouts.push(g); return g; }).sort((a, b) => a.startedMs - b.startedMs);
  for (const w of healedWorkouts) dbPut('workouts', w).catch(() => {});
  store.draft = repairWorkout(newestDraft(draftDb, lsDraft()));
  // v1.51.1: WOD days from before v1.50.4 never counted for the streak; the history puts them back (never lowers it)
  // Security nightly 2026-12-11 (OUR DESIGN): a repair step must never stop the app from opening
  let healed = store.game;
  try { healed = healStreak(store.game, store.workouts, todayKey()); } catch (e) { console.warn('healStreak skipped', e); }
  if (healed !== store.game) { store.game = healed; await dbPut('game', healed, 'me').catch(() => {}); }
  recompute();
  await collectFinishedQuests();
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') collectFinishedQuests(); });
}

/** Finished quests whose day (or week) is over are collected for you (v1.61, OUR DESIGN). Never allowed to stop the app. */
export async function collectFinishedQuests() {
  try {
    if (!data()?.quests) return 0;
    const r = autoClaimPast(store.game, data().quests, todayKey(), Date.now(), store.workouts, data().byId);
    if (!r) return 0;
    await saveGame(r.game);
    return r.claimed.length;
  } catch (e) { console.warn('collectFinishedQuests skipped', e); return 0; }
}

export const bodyweightKg = () => latestBodyweight(store.bwLog);

export async function saveProfile(profile, kg, now = Date.now()) {
  store.profile = profile;
  const ops = [['put', 'profile', profile, 'me']];
  if (kg != null && kg !== bodyweightKg()) {
    const entry = bodyweightEntry(kg, now);
    store.bwLog.push(entry);
    ops.push(['put', 'bodyweight', entry]);
  }
  await dbBatch(ops);
  emit();
}

/* ---- draft: sync mirror in localStorage on every change, IndexedDB write debounced ---- */
let timer = null;
export function setDraft(w) { store.draft = w; touchDraft(); emit(); }
export function touchDraft() {
  const w = store.draft;
  if (!w) return;
  w.updatedMs = Date.now();
  try { localStorage.setItem(LS_DRAFT, JSON.stringify(w)); } catch { /* ignore */ }
  clearTimeout(timer);
  timer = setTimeout(flushDraft, 400);
}
export async function flushDraft() {
  clearTimeout(timer);
  if (store.draft) await dbPut('draft', store.draft, 'current').catch(() => {});
}
export async function clearDraft() {
  clearTimeout(timer);
  store.draft = null;
  try { localStorage.removeItem(LS_DRAFT); } catch { /* ignore */ }
  await dbDelete('draft', 'current').catch(() => {});
  emit();
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushDraft(); });
addEventListener('pagehide', flushDraft);

/** Commit a posted workout (result of postWorkout). Atomic: workout + cleared draft in one transaction. */
export async function saveGame(g) {
  store.game = g;
  recompute(); // quest LP counts toward the overall rank
  await dbPut('game', g, 'me').catch(() => {});
  emit();
}
/** Achievements that can be earned outside a workout (custom exercise, generated plan). */
export async function awardAchievements() {
  const r = evaluateAchievements({ game: store.game, achievements: data().achievements, workouts: store.workouts, customCount: store.custom.length, plansCount: store.plans.length, dayKey: todayKey() });
  if (!r.unlocked.length) return [];
  await saveGame(r.game);
  achievementListener?.(r.unlocked, r.reward);
  return r.unlocked;
}

export async function commitPost(result, game = null) {
  result.workouts.forEach(clampWorkout); // 2026-12-21 (OUR DESIGN): never save a workout the account would refuse
  store.workouts = result.workouts;
  if (game) store.game = game;
  const ops = [];
  const pid = result.workout.planDayId;
  if (pid) {
    const plan = store.plans.find((p) => pid.startsWith(`${p.id}:`));
    if (plan) { markPlanDone(plan, pid); ops.push(['put', 'plans', plan]); }
  }
  recompute();
  clearTimeout(timer);
  store.draft = null;
  try { localStorage.removeItem(LS_DRAFT); } catch { /* ignore */ }
  if (game) ops.push(['put', 'game', game, 'me']);
  await dbBatch([...ops, ...result.workouts.map((w) => ['put', 'workouts', w]), ['delete', 'draft', 'current']]);
  emit();
}

/** Saves a benchmark-workout (WOD) result. It never touches the live draft. Returns { before, after } overall ratings. */
export async function saveWodResult(w) {
  clampWorkout(w);
  const before = store.overall?.rating ?? 0;
  store.workouts = [...store.workouts.filter((x) => x.id !== w.id), w].sort((a, b) => a.startedMs - b.startedMs);
  recompute();
  // a WOD earns XP and drachmas like any workout and uses an active XP Shake / Drachma Boost (Elia 27.11); applyPost writes w.rewards
  const after = store.overall;
  const g = applyPost({ game: store.game, workout: w, workouts: store.workouts, byId: data().byId, now: Date.now(), overallRankIndex: after.pending ? -1 : rankIndex(after.rating),
    customCount: store.custom.length, plansCount: store.plans.length, achievements: data().achievements, pool: data().quests });
  store.game = g.game;
  recompute(); // quest LP counts toward the overall rank
  await dbBatch([['put', 'workouts', w], ['put', 'game', g.game, 'me']]);
  emit();
  return { before, after: store.overall?.rating ?? 0, rewards: g.rewards };
}
export async function deleteWodResult(id) {
  store.workouts = store.workouts.filter((x) => x.id !== id);
  recompute();
  await dbBatch([['delete', 'workouts', id], ['put', 'kv', await withDeleted([id]), 'deleted']]);
  emit();
}

/** Two phones (OUR DESIGN, 2026-12-11): deleted workout ids are remembered, so syncing with another phone never brings them back. */
async function withDeleted(ids) {
  const cur = await dbGet('kv', 'deleted').catch(() => null);
  const list = Array.isArray(cur?.workouts) ? cur.workouts.filter((x) => !ids.includes(x)) : [];
  return { workouts: [...list, ...ids].slice(-DELETED_KEEP) };
}

/** After editing or deleting history: recalculates everything and persists changed/removed records. */
export async function commitHistory(workouts, removedIds = []) {
  workouts.forEach(clampWorkout);
  const r = afterEdit(workouts, data().byId);
  store.workouts = r.workouts;
  recompute();
  await dbBatch([...r.workouts.map((w) => ['put', 'workouts', w]), ...removedIds.map((id) => ['delete', 'workouts', id]), ...(removedIds.length ? [['put', 'kv', await withDeleted(removedIds), 'deleted']] : [])]);
  emit();
}


/** Adds workouts read from a Strong/Hevy file (improvements doc item 7). Ranks, PR marks and stats are worked out again in time order; no XP, drachmas or streak. */
export async function importWorkouts(imported) {
  if (!imported?.length) return 0;
  await commitHistory([...store.workouts, ...imported]);
  return imported.length;
}
/** Workout ids that already exist or that the member deleted: an import never brings these back. */
export async function knownWorkoutIds() {
  const del = await dbGet('kv', 'deleted').catch(() => null);
  return new Set([...store.workouts.map((w) => w.id), ...(Array.isArray(del?.workouts) ? del.workouts : [])]);
}

/* ---- saved workouts, folders, plans ---- */
export async function saveRoutine(r) {
  const i = store.routines.findIndex((x) => x.id === r.id);
  if (i >= 0) store.routines[i] = r; else store.routines.push(r);
  await dbPut('routines', r); emit();
}
export async function deleteRoutine(id) { store.routines = store.routines.filter((r) => r.id !== id); await dbDelete('routines', id); emit(); }
export async function saveFolder(f) {
  const i = store.folders.findIndex((x) => x.id === f.id);
  if (i >= 0) store.folders[i] = f; else store.folders.push(f);
  await dbPut('folders', f); emit();
}
export async function removeFolder(id, folders, routines) {
  store.folders = folders;
  await dbBatch([['delete', 'folders', id], ...routines.filter((r) => r.folderId == null).map((r) => ['put', 'routines', r])]);
  emit();
}
export async function savePlan(p) {
  const i = store.plans.findIndex((x) => x.id === p.id);
  if (i >= 0) store.plans[i] = p; else store.plans.push(p);
  await dbPut('plans', p); emit();
  await awardAchievements();
}
export async function deletePlan(id) { store.plans = store.plans.filter((p) => p.id !== id); await dbDelete('plans', id); emit(); }

/* ---- custom exercises (record + photo blob) ---- */
export async function saveCustom(ex, blob = null) {
  const ops = [['put', 'custom', ex]];
  if (blob) ops.push(['put', 'blobs', blob, ex.imageBlobId]);
  await dbBatch(ops);
  const i = store.custom.findIndex((x) => x.id === ex.id);
  if (i >= 0) store.custom[i] = ex; else store.custom.push(ex);
  if (urls.has(ex.id)) URL.revokeObjectURL(urls.get(ex.id));
  let url = '';
  if (ex.imageBlobId) { const b = blob ?? await dbGet('blobs', ex.imageBlobId).catch(() => null); if (b) { url = URL.createObjectURL(b); urls.set(ex.id, url); } }
  const rec = registerCustom(ex, url);
  emit();
  await awardAchievements();
  return rec;
}
/** Where a custom exercise is used: blocks deleting it. */
export function customUsage(id) {
  const n = (list, f) => list.filter(f).length;
  return {
    workouts: n(store.workouts, (w) => w.entries.some((e) => e.exerciseId === id)) + (store.draft?.entries.some((e) => e.exerciseId === id) ? 1 : 0),
    routines: n(store.routines, (r) => r.entries.some((e) => e.exerciseId === id)),
    plans: n(store.plans, (p) => p.days.some((d) => d.entries.some((e) => e.exerciseId === id))),
  };
}
export async function deleteCustom(id) {
  const ex = store.custom.find((x) => x.id === id);
  const ops = [['delete', 'custom', id]];
  if (ex?.imageBlobId) ops.push(['delete', 'blobs', ex.imageBlobId]);
  await dbBatch(ops);
  store.custom = store.custom.filter((x) => x.id !== id);
  if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
  unregisterCustom(id);
  emit();
}

/** Rename an exercise in the current language (empty name = back to the original). */
export async function saveExerciseName(id, lang, name) {
  const all = renameExercise(id, lang, name);
  await dbPut('kv', all, 'renames');
  emit();
}

/** Requests for exercises that are missing from the library; Elia sends them to Claude, who adds them in an update. */
export async function saveRequests(list) {
  store.requests = list;
  await dbPut('kv', list, 'requests');
  emit();
}

/** Remember the bar / machine weight of an exercise (kg). 0 removes it: you type the total again. */
export async function saveBase(exerciseId, kg) {
  const next = { ...store.bases };
  if (kg > 0) next[exerciseId] = kg; else delete next[exerciseId];
  store.bases = next;
  await dbPut('kv', next, 'bases');
  emit();
}
export const baseOf = (exerciseId) => { const v = store.bases[exerciseId]; return Number.isFinite(v) && v > 0 ? v : 0; }; // tolerant of a bad stored value (security 20.12)

/** The note that belongs to an exercise (shown every time you do it). '' removes it. */
export async function saveNote(exerciseId, text) {
  const next = withNote(store.notes, exerciseId, text);
  store.notes = next;
  await dbPut('kv', next, 'notes');
  emit();
}
export const noteOf = (exerciseId) => (Object.hasOwn(store.notes, exerciseId) && typeof store.notes[exerciseId] === 'string' ? store.notes[exerciseId] : ''); // security 17.12: an id like "constructor" is not a note

/** The goal of an exercise (a number to reach with your best). A null/empty target removes it. Stays on this phone. */
export async function saveGoal(exerciseId, target) {
  const next = withGoal(store.goals, exerciseId, target);
  store.goals = next;
  await dbPut('kv', next, 'goals');
  emit();
}
export const goalOfExercise = (exerciseId) => goalOf(store.goals, exerciseId);
/** Marks goals as celebrated so the toast shows once. */
export async function markGoalsDone(ids) {
  const next = markReached(store.goals, ids);
  store.goals = next;
  await dbPut('kv', next, 'goals');
}

/* ---------- make-up workout (OUR DESIGN): exercises you did not get to, offered once as a one-time workout ---------- */
export const MAKEUP_DAYS = 4;
export async function saveMakeup(m) { store.makeup = m; await dbPut('kv', m, 'makeup').catch(() => {}); emit(); }
export async function clearMakeup() { store.makeup = null; await dbPut('kv', null, 'makeup').catch(() => {}); emit(); }
export const activeMakeup = (now = Date.now()) => (store.makeup?.entries?.length && now - store.makeup.createdMs < MAKEUP_DAYS * 86400000 ? store.makeup : null);

/* ---------- weekly schedule (OUR DESIGN) ---------- */
export async function saveSchedule(next) {
  store.schedule = cleanSchedule(next);
  await dbPut('kv', store.schedule, 'schedule').catch(() => {});
  emit();
}

/** Security nightly 2026-12-21 (OUR DESIGN): one-time repair when the account refuses this phone's data as invalid: cuts oversized workouts back to the caps. -> true when something changed. */
export async function repairLocalWorkouts() {
  const fixed = store.workouts.filter((w) => clampWorkout(w));
  if (!fixed.length) return false;
  await dbBatch(fixed.map((w) => ['put', 'workouts', w]));
  recompute();
  emit();
  return true;
}
