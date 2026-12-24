// Notifications tied to the account (OUR DESIGN, spec 4.6): the phone's Web Push subscription and the end-of-rest reminder.
// The server sends the reminder (pg_cron + the rest-push edge function), so it also arrives when the phone is locked.
import { authFetch, getSession } from './auth.js';
import { vapidKey } from './crew-api.js';
import { getSettings } from './storage.js';
import { base64UrlToBytes } from '../core/crew.mjs';
import { t, getLanguage } from '../core/i18n.mjs';
import { updatePushLang } from '../core/settings.mjs';
import { morningMessages, minuteOf } from '../core/morning.mjs';
import { store } from './store.js';
import { planText } from './schedule.js';

/** What the server needs for the morning reminder: on/off, the minute of the day, this phone's time zone, and the seven
 *  messages (today's plan, in the app's language). Written next to the push address. */
export function morningFields() {
  const s = getSettings();
  let tz = 'Asia/Jerusalem';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch { /* old browser: Israel */ }
  return { morning_on: s.morningReminder !== false, morning_minute: minuteOf(s.morningTime), tz, morning_msgs: morningMessages(store.schedule?.days, { textOf: planText, t, custom: s.morningCustom }) };
}

/**
 * Writes to the account's push row (security nightly 2026-12-25, OUR DESIGN). The row has ONE push address, and it may be a phone that signed out, so a phone
 * switches a reminder ON only for its own address. A morning reminder that is off may be claimed: the address moves to this phone (notifications allowed
 * here), so nobody loses one. The rest reminder is claimed when a rest starts. Times, texts and switching OFF work from any signed-in phone.
 */
async function patchPushRow(s, fields) {
  const rest = { ...fields }, on = ['morning_on', 'rest_enabled'].filter((k) => rest[k] === true);
  for (const k of on) delete rest[k];
  const patch = async (filter, body) => (await authFetch(`/rest/v1/user_push?user_id=eq.${s.user.id}${filter}`, { method: 'PATCH', body: JSON.stringify(body) })).ok;
  let ok = Object.keys(rest).length ? await patch('', rest) : true;
  // waits for the service worker (a just-opened app has none yet), but never for ever: a phone without one would hang here
  const reg = on.length && pushSupported() ? await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 5000))]) : null;
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) return ok;
  for (const k of on) ok = (await patch(`&sub->>endpoint=eq.${encodeURIComponent(sub.endpoint)}`, { [k]: true })) && ok;
  if (on.includes('morning_on') && Notification.permission === 'granted') ok = (await patch('&morning_on=is.false', { sub: sub.toJSON(), morning_on: true })) && ok;
  return ok;
}

let lastMorning = null;
/** Sends the morning reminder's settings and messages when they changed (the week plan, a saved workout's name, the time, the language). */
export async function syncMorning() {
  const s = await getSession().catch(() => null);
  if (!s) return;
  const f = morningFields();
  const key = JSON.stringify(f);
  if (key === lastMorning) return;
  try {
    if (await patchPushRow(s, f)) lastMorning = key;
  } catch { /* offline: next change or next start */ }
}

let lastUpdatePush = null;
/** "A new version is out" messages: the server keeps only the language to write in, or nothing (migration 054).
 *  -> false only when the server could not be reached. */
export async function syncUpdatePush() {
  const choice = getSettings().updatePush;
  if (typeof choice !== 'boolean') return true;
  const s = await getSession().catch(() => null);
  if (!s) return false;
  const update_lang = updatePushLang(choice, getLanguage());
  const key = `${s.user.id}:${update_lang}`;
  if (key === lastUpdatePush) return true;
  try {
    const r = await authFetch(`/rest/v1/user_push?user_id=eq.${s.user.id}`, { method: 'PATCH', body: JSON.stringify({ update_lang }) });
    if (r.ok) lastUpdatePush = key;
    // 400: the server does not have the column yet (the demo, before the database change): the choice stays on the phone
    return r.ok || r.status === 400;
  } catch { return false; }
}

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** The phone's push subscription (asks for permission first). Throws 'unsupported' or 'denied'. */
export async function ensureSubscription() {
  if (!pushSupported()) throw new Error('unsupported');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('denied');
  const reg = await navigator.serviceWorker.ready;
  return (await reg.pushManager.getSubscription()) ?? reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(await vapidKey()) });
}

/** Turns on the account's notifications (rest alarm). Returns 'on' | 'denied' | 'unsupported' | 'offline'. */
export async function enablePush() {
  let sub;
  try { sub = await ensureSubscription(); } catch (e) { return e.message === 'denied' ? 'denied' : 'unsupported'; }
  const s = await getSession();
  if (!s) return 'offline';
  try {
    const r = await authFetch('/rest/v1/user_push?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: s.user.id, sub: sub.toJSON(), rest_enabled: getSettings().restPush !== false, updated_at: new Date().toISOString(), ...morningFields() }) });
    lastUpdatePush = null; // the row may be new: say again whether update messages are wanted
    return r.ok ? 'on' : 'offline';
  } catch { return 'offline'; }
}

/** Stops rest notifications for this account (the crew notifications are separate). */
export async function setRestPush(on) {
  const s = await getSession();
  if (!s) return;
  try { await patchPushRow(s, { rest_enabled: !!on }); } catch { /* offline: the setting still stops new reminders */ }
}

/** Writes the account's two switches (end of rest, morning reminder) on the server now. -> true when the server took them. */
export async function saveAccountPush() {
  const s = await getSession().catch(() => null);
  if (!s) return false;
  const f = morningFields();
  try {
    const ok = await patchPushRow(s, { rest_enabled: getSettings().restPush !== false, ...f });
    if (ok) lastMorning = JSON.stringify(f);
    return ok;
  } catch { return false; }
}

/**
 * Sign-out (security nightly 2026-12-25, OUR DESIGN): the account's push row stayed on, so its morning reminder (the plan's text) kept arriving on a phone
 * it had signed out of. Switches both reminders off and drops a waiting rest alarm, only when the account's push address is THIS phone's (another phone
 * of the same account keeps its reminders). The next sign-in turns them back on from the settings (patchPushRow). Silent offline.
 */
export async function pauseAccountPush() {
  try {
    const s = await getSession();
    if (!s || !pushSupported()) return;
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (!sub) return;
    const r = await authFetch(`/rest/v1/user_push?user_id=eq.${s.user.id}&sub->>endpoint=eq.${encodeURIComponent(sub.endpoint)}&select=user_id`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ morning_on: false, rest_enabled: false }) }, 5000);
    if (r.ok && (await r.json()).length) {
      await authFetch(`/rest/v1/rest_alarms?user_id=eq.${s.user.id}`, { method: 'DELETE' }, 5000);
      // a signed-out phone gets no "new version" message either. A separate request: before the database change the column does not exist and it fails alone.
      await authFetch(`/rest/v1/user_push?user_id=eq.${s.user.id}`, { method: 'PATCH', body: JSON.stringify({ update_lang: null }) }, 5000);
      lastUpdatePush = '';
    }
  } catch { /* offline: sign-out goes on */ }
}

/** The account keeps one push address. The phone you train on claims it when a rest starts (no question asked: only when
 *  notifications are already allowed here), so the reminder reaches the phone in your hand, not the one that enabled it last. */
async function claimPushRow(s) {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (!sub) return;
  await authFetch('/rest/v1/user_push?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: s.user.id, sub: sub.toJSON(), rest_enabled: getSettings().restPush !== false, updated_at: new Date().toISOString(), ...morningFields() }) });
}

// Reminder requests go out one after another, in the order they were made: a slow "schedule" must never land after the
// "cancel" that followed it (the server would keep a reminder nobody wants).
let chain = Promise.resolve();
const inOrder = (fn) => (chain = chain.then(fn, fn));

/** Asks the server to notify at fireAtMs. Silent on every failure: the in-app alert still works. */
export const scheduleRestAlarm = (fireAtMs, title, body) => inOrder(() => sendRestAlarm(fireAtMs, title, body));
export const cancelRestAlarm = () => inOrder(sendCancel);

async function sendRestAlarm(fireAtMs, title, body) {
  if (!getSettings().restPush) return;
  try {
    const s = await getSession();
    if (!s) return;
    await claimPushRow(s).catch(() => {});
    await authFetch('/rest/v1/rest_alarms?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: s.user.id, fire_at: new Date(fireAtMs).toISOString(), title: String(title).slice(0, 80), body: String(body).slice(0, 160) }) });
  } catch { /* offline */ }
}

async function sendCancel() {
  try {
    const s = await getSession();
    if (!s) return;
    await authFetch(`/rest/v1/rest_alarms?user_id=eq.${s.user.id}`, { method: 'DELETE' });
  } catch { /* offline */ }
}
