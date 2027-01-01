// Export / import / reset. All-or-nothing: an import is one IndexedDB transaction, so a failure leaves the old data untouched.
import { dbAll, dbGet, dbBatch, dbWipe, openDb, STORES } from './db.js';
import { store } from './store.js';
import { getSettings, updateSettings, forgetSettings } from './storage.js';
import { cleanPauses } from '../core/pause.mjs';
import { cleanNotes } from '../core/notes.mjs';
import { cleanGoals } from '../core/goals.mjs';
import { stripCoercers } from '../core/draft.mjs';
import { APP_VERSION } from '../version.js';
import { buildBackup, mergeData, validateBackup, cleanRenames, cleanBases, repairWorkout } from '../core/backup.mjs';

const blobToDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
/** A stored photo comes back as a data: URL. Decoded here (fetch(data:) is blocked by the CSP); anything else is ignored (v1.51.2). */
function dataUrlToBlob(url) {
  const m = /^data:([\w.+-]+\/[\w.+-]+)?(;base64)?,(.*)$/s.exec(typeof url === 'string' ? url : '');
  if (!m) return null;
  try {
    const raw = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i) & 255;
    return new Blob([bytes], { type: m[1] || 'application/octet-stream' });
  } catch { return null; }
}
/** Settings that belong to the person (they travel with the account); device-only ones (export dates) stay on the phone. */
const SYNCED_SETTINGS = ['lang', 'theme', 'rankAccent', 'reducedMotion', 'dumbbellTotal', 'sharePlan', 'weeklyGoal', 'autoRoutineWeight', 'restSound', 'restVibrate', 'restPush', 'morningReminder', 'morningTime', 'morningCustom', 'pauses'];
const pickSettings = (src) => Object.fromEntries(SYNCED_SETTINGS.filter((k) => src?.[k] !== undefined).map((k) => [k, k === 'pauses' ? cleanPauses(src[k]) : src[k]])); // pause days are cleaned: a changed file cannot add days

/** Everything that belongs to the user, as plain JSON (photos become data URLs). The draft is not included. */
export async function collectData() {
  const [profile, bodyweight, workouts, routines, folders, plans, custom, game, renames, requests, bases, notes, schedule, crew, deleted, goals] = await Promise.all([
    dbGet('profile', 'me'), dbAll('bodyweight'), dbAll('workouts'), dbAll('routines'), dbAll('folders'), dbAll('plans'), dbAll('custom'), dbGet('game', 'me'), dbGet('kv', 'renames'), dbGet('kv', 'requests'), dbGet('kv', 'bases'), dbGet('kv', 'notes'), dbGet('kv', 'schedule'), dbGet('kv', 'crew'), dbGet('kv', 'deleted'), dbGet('kv', 'goals'),
  ]);
  const blobs = {};
  for (const ex of custom) {
    if (!ex.imageBlobId) continue;
    const b = await dbGet('blobs', ex.imageBlobId);
    if (b) blobs[ex.imageBlobId] = await blobToDataUrl(b);
  }
  const kept = cleanGoals(goals); // left out when there are none, so an update alone does not mark every phone as changed
  return { ...(Object.keys(kept).length ? { goals: kept } : {}), profile: profile ?? null, bodyweight, workouts, routines, folders, plans, custom, blobs, game: game ?? null, renames: cleanRenames(renames), requests: requests ?? [], bases: cleanBases(bases), notes: cleanNotes(notes), schedule: schedule ?? null, crew: crew ?? null, deleted: { workouts: Array.isArray(deleted?.workouts) ? deleted.workouts : [] }, settings: pickSettings(getSettings()) };
}

export const backupFileName = (now = Date.now()) => `demigod-backup-${new Date(now).toISOString().slice(0, 10)}.json`;

/** Returns 'shared' | 'downloaded' | 'cancelled'. Records the export time only when the file really left the app. */
export async function exportBackup(now = Date.now()) {
  const backup = buildBackup({ data: await collectData(), appVersion: APP_VERSION, now });
  const name = backupFileName(now);
  const file = new File([JSON.stringify(backup)], name, { type: 'application/json' });
  let result = 'downloaded';
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Demigod' }); result = 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  if (result === 'downloaded') {
    const url = URL.createObjectURL(file);
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  await updateSettings({ lastExportAt: now });
  return result;
}

export async function readBackupFile(file) {
  if (file.size > 100 * 1024 * 1024) return { ok: false, error: 'format' };
  return validateBackup(await file.text());
}

/** mode: 'replace' | 'merge'. Throws if the transaction fails (then nothing was changed). */
export async function applyImport(backup, mode, { since = null } = {}) {
  const incoming = stripCoercers(backup.data);
  const data = mode === 'merge' ? mergeData(await collectData(), incoming) : incoming;
  const blobs = {};
  for (const [id, url] of Object.entries(data.blobs ?? {})) { const b = dataUrlToBlob(url); if (b) blobs[id] = b; }
  const ops = [];
  if (mode === 'replace') for (const s of Object.keys(STORES)) if (s !== 'kv') ops.push(['clear', s]);
  if (data.profile) ops.push(['put', 'profile', data.profile, 'me']);
  for (const e of data.bodyweight ?? []) ops.push(['put', 'bodyweight', e]);
  for (const w of data.workouts ?? []) ops.push(['put', 'workouts', repairWorkout(w)]);
  for (const k of ['routines', 'folders', 'plans', 'custom']) for (const x of data[k] ?? []) ops.push(['put', k, x]);
  for (const [id, b] of Object.entries(blobs)) ops.push(['put', 'blobs', b, id]);
  if (data.game) ops.push(['put', 'game', data.game, 'me']);
  ops.push(['put', 'kv', data.renames ?? {}, 'renames'], ['put', 'kv', data.requests ?? [], 'requests'], ['put', 'kv', data.bases ?? {}, 'bases'], ['put', 'kv', cleanNotes(data.notes), 'notes'], ['put', 'kv', data.schedule ?? null, 'schedule'], ['put', 'kv', { workouts: Array.isArray(data.deleted?.workouts) ? data.deleted.workouts : [] }, 'deleted']);
  if (data.crew) ops.push(['put', 'kv', data.crew, 'crew']);
  if (data.goals !== undefined) ops.push(['put', 'kv', cleanGoals(data.goals), 'goals']); // a copy without goals leaves the phone's alone
  await openDb();
  if (await dbBatch(ops, { since }) === false) return false; // something was written while this was prepared
  try { localStorage.removeItem('dg.draft'); } catch { /* ignore */ }
  if (mode === 'replace' && backup.data.settings) {
    const next = pickSettings(backup.data.settings);
    if (!next.lang) delete next.lang;
    await updateSettings(next);
  }
}

/** Wipes every store and every dg.* key. Nothing in memory can be written back afterwards, so the caller must reload the page.
 *  `lang` and `kv` are the only things that are put on the clean phone. */
export async function resetAll({ lang = null, kv = {} } = {}) {
  const settings = forgetSettings(lang);
  await dbWipe(lang ? { ...kv, 'dg.settings': settings } : kv);
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('dg.')).forEach((k) => localStorage.removeItem(k));
    if (lang) localStorage.setItem('dg.settings', JSON.stringify(settings));
    localStorage.setItem('dg.wiped', String(Date.now()));
  } catch { /* ignore */ }
}

export const hasData = () => store.workouts.length > 0 || store.routines.length > 0 || store.plans.length > 0 || store.custom.length > 0;
