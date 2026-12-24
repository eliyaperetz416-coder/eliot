import { h } from './dom.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { button, list, listRow, openSheet, segmented, showToast, backLink, miniStepper } from './components.js';
import { activePause, canStartPause, startPause, endPause, pausesUsed, PAUSE_MAX_DAYS, PAUSE_MAX_PER_YEAR } from '../core/pause.mjs';
import { formatDate } from './format.js';
import { getSettings, updateSettings } from './storage.js';
import { GAME_PARTS, shouldAskUpdatePush } from '../core/settings.mjs';
import { exportBackup, resetAll } from './backup.js';
import { openImportSheet } from './import-history.js';
import { recompute, todayKey, store } from './store.js';
import { APP_VERSION } from '../version.js';
import { retireLink } from './link-state.js';
import { getSession, signOut, authFetch, startGoogleSignIn } from './auth.js';
import { signedInWithin, REAUTH_S } from '../core/pkce.mjs';
import { syncNow, syncState, onSync, markCleanSignOut } from './sync.js';
import { usageOf, WARN_AT } from '../core/sync.mjs';
import { dbGet, dbPut, dbDelete } from './db.js';
import { enablePush, setRestPush, saveAccountPush, cancelRestAlarm, pauseAccountPush, syncUpdatePush } from './push.js';
import { morningMessages, cleanCustom, CASES, TITLE_MAX, BODY_MAX, WORKOUT_TOKENS } from '../core/morning.mjs';
import { crew, leaveCrew, enablePush as enableCrewPush, disablePush as disableCrewPush } from './crew-state.js';

/**
 * Your own words for the morning reminder (v1.52, a friend's request). Three messages: a training day, a rest day and a day
 * with nothing planned. {workout} (or its Hebrew twin) becomes today's plan. Empty = the app's text. OUR DESIGN.
 */
function morningTextSheet(onDone) {
  const he = getLanguage() === 'he', token = WORKOUT_TOKENS[he ? 'he' : 'en'];
  const cur = cleanCustom(getSettings().morningCustom) ?? {};
  const example = t('set.morning.example');
  const fields = {};
  const preview = (k) => h('div', { class: 'morning-preview', 'aria-live': 'polite' });
  const section = (k) => {
    const title = h('input', { class: 'text-input', id: `mt-${k}-t`, maxlength: TITLE_MAX, dir: 'auto', value: cur[k]?.title ?? '', placeholder: t(`morning.${k}.title`, { what: example }) });
    const body = h('textarea', { class: 'notes-input', id: `mt-${k}-b`, rows: 2, maxlength: BODY_MAX, dir: 'auto', placeholder: t(`morning.${k}.body`) }, cur[k]?.body ?? '');
    const pv = preview(k);
    const show = () => {
      const m = morningMessages({ 0: k === 'train' ? [{ kind: 'workout' }] : k === 'rest' ? [{ kind: 'rest' }] : [] }, { textOf: () => example, t, custom: { [k]: { title: title.value, body: body.value } } })[0];
      pv.replaceChildren(h('b', { dir: 'auto', text: m.title }), h('span', { dir: 'auto', text: m.body }));
    };
    title.addEventListener('input', show); body.addEventListener('input', show); show();
    fields[k] = { title, body };
    const addWorkout = k === 'train' ? button({ label: t('set.morning.addWorkout'), variant: 'ghost', icon: 'plus', onClick: () => {
      const el = document.activeElement === body ? body : title;
      const at = el.selectionStart ?? el.value.length;
      el.value = `${el.value.slice(0, at)}${token}${el.value.slice(el.selectionEnd ?? at)}`.slice(0, Number(el.maxLength));
      el.dispatchEvent(new Event('input')); el.focus();
    } }) : null;
    return h('section', { class: 'card stack morning-edit' },
      h('h3', { class: 'row-title', text: t(`set.morning.case.${k}`) }),
      h('label', { class: 'row-sub', for: title.id, text: t('set.morning.titleLabel') }), h('div', { class: 'field-box' }, title),
      h('label', { class: 'row-sub', for: body.id, text: t('set.morning.bodyLabel') }), body,
      addWorkout, h('div', { class: 'row-sub', text: t('set.morning.preview') }), pv);
  };
  const sh = openSheet({ title: t('set.morning.edit'), tall: true, content: h('div', { class: 'stack' },
    h('p', { class: 'row-sub', text: t('set.morning.edit.hint', { token }) }),
    ...CASES.map(section),
    button({ label: t('common.save'), block: true, onClick: async () => {
      const raw = Object.fromEntries(CASES.map((k) => [k, { title: fields[k].title.value, body: fields[k].body.value }]));
      await updateSettings({ morningCustom: cleanCustom(raw) });
      sh.close(); showToast({ message: t('set.morning.saved') }); onDone?.();
    } }),
    button({ label: t('set.morning.reset'), variant: 'secondary', block: true, onClick: async () => {
      await updateSettings({ morningCustom: null }); sh.close(); showToast({ message: t('set.morning.resetDone') }); onDone?.();
    } })) });
}

// Deleting needs a Google sign-in from the last 15 minutes (the server checks the same, migration 020): a phone left open
// on a table cannot be used to erase the account. Before signing in again we note it, so the app comes back to this sheet.
const REAUTH_KEY = 'reauth-delete';
function reauthSheet() {
  const sh = openSheet({ title: t('set.delete'), content: h('div', { class: 'stack' },
    h('p', { text: t('set.delete.reauth') }),
    h('div', { class: 'reauth-go' }, button({ label: t('set.delete.reauth.go'), block: true, onClick: async () => { await dbPut('kv', Date.now(), REAUTH_KEY); startGoogleSignIn(); } })),
    button({ label: t('common.cancel'), variant: 'ghost', block: true, onClick: () => sh.close() })) });
}

/** Back from that sign-in: open the delete sheet again (once, and only within the 15 minutes). */
async function resumeDelete() {
  const at = await dbGet('kv', REAUTH_KEY).catch(() => null);
  if (!at) return;
  await dbDelete('kv', REAUTH_KEY).catch(() => {});
  const s = await getSession().catch(() => null);
  if (Date.now() - at < REAUTH_S * 1000 && s && signedInWithin(s.accessToken, Date.now())) deleteFlow();
}

/** Deletes the account (server: delete_my_account, which cascades to every account table) and then this phone's data. */
function deleteFlow() {
  const word = t('set.delete.word');
  const input = h('input', { class: 'text-input', type: 'text', autocomplete: 'off', autocapitalize: 'off', 'aria-label': t('set.delete.type', { word }) });
  const go = button({ label: t('set.delete.go'), variant: 'danger', block: true, disabled: true, onClick: async () => {
    go.disabled = true;
    const s = await getSession().catch(() => null);
    if (!s || !signedInWithin(s.accessToken, Date.now())) { sh.close(); reauthSheet(); return; }
    // the crew spot first: it lives outside the account, so once the account is gone nothing could remove it any more
    if (crew.local) { try { await leaveCrew(); } catch { showToast({ message: t('set.delete.failed'), duration: 6000 }); go.disabled = false; return; } }
    try {
      const r = await authFetch('/rest/v1/rpc/delete_my_account', { method: 'POST', body: '{}' });
      if (!r.ok) {
        const why = await r.json().catch(() => null);
        if (why?.message === 'reauth') { sh.close(); reauthSheet(); return; }
        throw new Error(`http_${r.status}`);
      }
    } catch { showToast({ message: t('set.delete.failed'), duration: 6000 }); go.disabled = false; return; }
    await retireLink();
    await resetAll();
    sh.close();
    setTimeout(() => { location.hash = ''; location.reload(); }, 300);
  } });
  input.addEventListener('input', () => { go.disabled = input.value.trim().toLowerCase() !== word.toLowerCase(); });
  const sh = openSheet({ title: t('set.delete'), content: h('div', { class: 'stack' },
    h('p', { text: t('set.delete.body') }), h('p', { class: 'row-sub', text: t('set.delete.type', { word }) }),
    h('div', { class: 'field-box' }, input), go,
    button({ label: t('common.cancel'), variant: 'ghost', block: true, onClick: () => sh.close() })) });
}

function creditsSheet() {
  const sh = openSheet({ title: t('set.credits'), content: h('div', { class: 'stack' }, h('p', { text: t('set.credits.body') }),
    button({ label: t('common.close'), variant: 'ghost', block: true, onClick: () => sh.close() })) });
}

function installSheet() {
  const sh = openSheet({ title: t('set.install'), content: h('div', { class: 'stack' },
    h('ol', { class: 'tour-list' }, ['ob.install.ios.1', 'ob.install.ios.2', 'ob.install.ios.3'].map((k, i) => h('li', {}, h('span', { class: 'tour-n display', text: String(i + 1) }), h('span', { text: t(k) })))),
    h('p', { class: 'row-sub', text: t('ob.install.menu') }),
    button({ label: t('common.close'), variant: 'ghost', block: true, onClick: () => sh.close() })) });
}

const yesNo = (label, key, after) => segmented({ label, value: getSettings()[key] === false ? 'no' : 'yes', onChange: async (v) => { await updateSettings({ [key]: v === 'yes' }); after?.(v === 'yes'); }, options: [{ value: 'yes', label: t('set.yes') }, { value: 'no', label: t('set.no') }] });

/** How much of the account's room the saved copy uses (OUR DESIGN, 2026-12-13): a plain line, a warning from 70%. */
function spaceLine(bytes) {
  const u = usageOf(bytes);
  if (u == null) return '';
  const pct = Math.min(999, Math.round(u * 100));
  if (u >= 1) return t('sync.space.full');
  if (u >= WARN_AT) return t('sync.space.warn', { pct });
  return pct < 1 ? t('sync.space.low') : t('sync.space', { pct });
}

export function settingsScreen({ onLanguage }) {
  const root = h('main', { class: 'screen' });
  let session = null;
  function draw() {
    const s = getSettings();
    root.replaceChildren(
      backLink('#/profile', t('tab.profile')),
      h('header', { class: 'screen-head' }, icon('settings', 'mark'), h('h1', { text: t('set.title') })),

      h('div', { class: 'section-label', text: t('set.account') }),
      list([
        listRow({ title: session?.user?.name || session?.user?.email || '-', sub: session?.user?.email ?? '', icon: 'profile' }),
        listRow({ title: t(`sync.state.${syncState.status}`, {}), sub: session ? spaceLine(syncState.bytes) : '', icon: 'shield' }),
        listRow({ title: t('set.account.signout'), icon: 'refresh', onClick: () => { // OUR DESIGN (23.12): one tap used to sign you out and send you back to the first screens; now it asks first
          const ask = openSheet({ title: t('set.account.signout'), content: h('div', { class: 'stack' },
            button({ label: t('set.account.signout'), variant: 'danger', block: true, onClick: async () => {
              ask.close();
              if (session && (await syncNow()) !== 'ok') { showToast({ message: t('set.signout.unsaved'), duration: 6000 }); return; } // save first: nothing may be left only on this phone
              await pauseAccountPush();
              if (session && !store.draft) await markCleanSignOut(); // an open workout is not saved anywhere else (security 2026-12-25, OUR DESIGN)
              await signOut();
              await dbPut('kv', false, 'onboarded').catch(() => {});
              location.hash = ''; location.reload();
            } }),
            button({ label: t('common.cancel'), variant: 'ghost', block: true, onClick: () => ask.close() })) });
        } }),
      ]),

      h('div', { class: 'section-label', text: t('set.training') }),
      h('div', { class: 'field' }, h('label', { text: t('set.goal') }),
        segmented({ label: t('set.goal'), value: String(s.weeklyGoal ?? 3), onChange: async (v) => { await updateSettings({ weeklyGoal: Number(v) }); recompute(); draw(); }, options: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: String(n), label: String(n) })) })),
      h('div', { class: 'field' }, h('label', { text: t('set.autoweight') }),
        segmented({ label: t('set.autoweight'), value: s.autoRoutineWeight === false ? 'off' : 'on', onChange: async (v) => { await updateSettings({ autoRoutineWeight: v === 'on' }); draw(); }, options: [{ value: 'on', label: t('set.autoweight.on') }, { value: 'off', label: t('set.autoweight.off') }] })),
      list([
        listRow({ title: t('set.rest'), icon: 'bolt', end: restSummary(s), onClick: () => settingsSheet(t('set.rest'), (refresh) => [
          h('div', { class: 'field' }, h('label', { text: t('set.rest.sound') }), yesNo(t('set.rest.sound'), 'restSound', refresh)),
          h('div', { class: 'field' }, h('label', { text: t('set.rest.vibrate') }), yesNo(t('set.rest.vibrate'), 'restVibrate', refresh)),
          h('div', { class: 'field' }, h('label', { text: t('set.rest.push') }), yesNo(t('set.rest.push'), 'restPush', (on) => { setRestPush(on); refresh(); })),
        ], draw) }),
        listRow({ title: t('set.morning'), icon: 'bolt', end: s.morningReminder === false ? t('set.no') : (s.morningTime ?? '08:00'), onClick: () => settingsSheet(t('set.morning'), (refresh) => [
          h('div', { class: 'field' }, h('label', { text: t('set.morning') }), yesNo(t('set.morning'), 'morningReminder', refresh)),
          getSettings().morningReminder === false ? null : h('div', { class: 'field' }, h('label', { for: 'morning-time', text: t('set.morning.time') }),
            h('div', { class: 'field-box' }, (() => {
              const el = h('input', { class: 'text-input', type: 'time', id: 'morning-time', value: getSettings().morningTime ?? '08:00', step: 300, dir: 'ltr' });
              el.addEventListener('change', async () => { if (/^\d{2}:\d{2}$/.test(el.value)) { await updateSettings({ morningTime: el.value }); draw(); } });
              return el;
            })())),
          getSettings().morningReminder === false ? null : list([listRow({ title: t('set.morning.edit'), icon: 'edit', onClick: () => morningTextSheet(refresh) })]),
        ], draw) }),
        listRow({ title: t('set.pause'), icon: 'refresh', end: activePause(s.pauses ?? [], todayKey()) ? t('set.pause.on', { date: pauseDate(activePause(s.pauses ?? [], todayKey()).to) }) : t('set.pause.count.short', { n: pausesUsed(s.pauses ?? [], todayKey()), k: PAUSE_MAX_PER_YEAR }), onClick: () => settingsSheet(t('set.pause'), pauseBody, draw) }),
      ]),

      h('div', { class: 'section-label', text: t('set.look') }),
      h('div', { class: 'field' }, h('label', { text: t('set.language') }),
        segmented({ label: t('set.language'), value: getLanguage(), onChange: (l) => onLanguage(l), options: [{ value: 'he', label: t('lang.he'), lang: 'he' }, { value: 'en', label: t('lang.en'), lang: 'en' }] })),
      h('div', { class: 'field' }, h('label', { text: t('set.theme') }),
        segmented({ label: t('set.theme'), value: ['marble', 'midnight'].includes(s.theme) ? s.theme : 'dark', onChange: async (v) => { await updateSettings({ theme: v }); draw(); }, options: [{ value: 'dark', label: t('set.theme.dark') }, { value: 'midnight', label: t('set.theme.midnight') }, { value: 'marble', label: t('set.theme.marble') }] })),
      list([
        listRow({ title: t('set.simple'), icon: 'shield', end: GAME_PARTS.every((k) => s[k] === false) ? t('set.simple.on') : GAME_PARTS.every((k) => s[k] !== false) ? t('set.simple.all') : t('set.simple.custom'), onClick: () => settingsSheet(t('set.simple'), (refresh) => [
          h('p', { class: 'row-sub', text: t('set.simple.hint') }),
          h('div', { class: 'field' }, h('label', { text: t('set.simple.mode') }),
            segmented({ label: t('set.simple.mode'), value: GAME_PARTS.every((k) => getSettings()[k] === false) ? 'simple' : GAME_PARTS.every((k) => getSettings()[k] !== false) ? 'all' : 'custom',
              onChange: async (v) => { if (v === 'custom') return; await updateSettings(Object.fromEntries(GAME_PARTS.map((k) => [k, v === 'all']))); refresh(); },
              options: [{ value: 'all', label: t('set.simple.all') }, { value: 'simple', label: t('set.simple.on') }] })),
          ...GAME_PARTS.map((k) => h('div', { class: 'field' }, h('label', { text: t(`set.simple.${k}`) }), yesNo(t(`set.simple.${k}`), k, refresh))),
        ], draw) }),
        listRow({ title: t('set.stretch.after'), icon: 'refresh', end: s.stretchAfter === true ? t('set.yes') : t('set.no'), onClick: () => settingsSheet(t('set.stretch.after'), (refresh) => [
          h('p', { class: 'row-sub', text: t('set.stretch.hint') }),
          h('div', { class: 'field' }, yesNo(t('set.stretch.after'), 'stretchAfter', refresh)),
        ], draw) }),
        listRow({ title: t('set.options'), icon: 'settings', onClick: () => settingsSheet(t('set.options'), (refresh) => [
          h('div', { class: 'field' }, h('label', { text: t('set.busy') }),
            segmented({ label: t('set.busy'), value: ['quiet', 'busy'].includes(getSettings().gymBusy) ? getSettings().gymBusy : 'normal', onChange: async (v) => { await updateSettings({ gymBusy: v }); refresh(); }, options: ['quiet', 'normal', 'busy'].map((k) => ({ value: k, label: t(`set.busy.${k}`) })) }),
            h('p', { class: 'row-sub', text: t('set.busy.hint') })),
          h('div', { class: 'field' }, h('label', { text: t('set.accent') }),
            segmented({ label: t('set.accent'), value: getSettings().rankAccent === true ? 'rank' : 'fixed', onChange: async (v) => { await updateSettings({ rankAccent: v === 'rank' }); refresh(); }, options: [{ value: 'fixed', label: t('set.accent.fixed') }, { value: 'rank', label: t('set.accent.rank') }] })),
          h('div', { class: 'field' }, h('label', { text: t('set.motion') }),
            segmented({ label: t('set.motion'), value: getSettings().reducedMotion ? 'on' : 'off', onChange: async (v) => { await updateSettings({ reducedMotion: v === 'on' }); refresh(); }, options: [{ value: 'off', label: t('set.motion.off') }, { value: 'on', label: t('set.motion.on') }] }),
            h('p', { class: 'row-sub', text: t('set.motion.hint') })),
        ], draw) }),
      ]),

      h('div', { class: 'section-label', text: t('set.perm') }),
      list([
        listRow({ title: t('set.notify'), icon: 'bolt', end: t(Object.values(notifyState()).some(Boolean) ? 'set.yes' : 'set.no'), onClick: () => settingsSheet(t('set.notify'), notifyBody, draw) }),
        listRow({ title: t('set.download'), icon: 'download', onClick: async () => {
          try { const r = await exportBackup(); if (r !== 'cancelled') showToast({ message: t('set.download.done') }); } catch { showToast({ message: t('set.download.failed') }); }
        } }),
        listRow({ title: t('set.import'), icon: 'download', onClick: openImportSheet }),
        listRow({ title: t('privacy.link'), icon: 'shield', onClick: () => { location.hash = '#/privacy'; } }),
      ]),

      h('div', { class: 'section-label', text: t('set.more') }),
      list([
        listRow({ title: t('set.install'), icon: 'download', onClick: installSheet }),
        listRow({ title: t('set.numbers'), icon: 'info', onClick: () => { location.hash = '#/numbers'; } }),
        listRow({ title: t('set.credits'), icon: 'shield', onClick: creditsSheet }),
        listRow({ title: t('app.name'), icon: 'bolt', end: h('span', { class: 'num', dir: 'ltr', text: `${t('profile.version')} ${APP_VERSION}` }) }),
      ]),
      h('div', { style: 'padding-block-start:16px' }, list([listRow({ title: t('set.delete'), sub: t('set.delete.sub'), icon: 'trash', onClick: deleteFlow })])));
  }
  draw();
  getSession().then((x) => { session = x; draw(); resumeDelete(); });
  const off = onSync(() => { if (root.isConnected) draw(); else off(); });
  return root;
}


/* One window for every notification (OUR DESIGN, Elia 24.12: there was no way to switch them off in Settings). A switch says "yes" only
 * when that notification can really arrive on this phone: allowed in the phone's own settings, and not switched off. */
function notifyState() {
  const allowed = typeof Notification !== 'undefined' && Notification.permission === 'granted', s = getSettings();
  return { rest: allowed && s.restPush !== false, morning: allowed && s.morningReminder !== false, ...(crew.local ? { crew: allowed && !!crew.local.push } : {}), updates: allowed && s.updatePush === true };
}
/** Switches the given kinds on or off, here and on the server. -> null, or the key of the message to show. */
async function setNotify(kinds, on) {
  if (on) {
    const r = await enablePush(); // asks for permission the first time
    if (r !== 'on') return r === 'denied' ? 'set.perm.denied' : r === 'unsupported' ? 'set.perm.unsupported' : 'set.notify.offline';
  }
  let ok = true;
  const patch = { ...(kinds.includes('rest') ? { restPush: on } : {}), ...(kinds.includes('morning') ? { morningReminder: on } : {}) };
  if (Object.keys(patch).length) {
    await updateSettings(patch);
    if (patch.restPush === false) cancelRestAlarm(); // a rest already running sends nothing either
    ok = await saveAccountPush();
  }
  if (kinds.includes('updates')) {
    await updateSettings({ updatePush: on });
    ok = (await syncUpdatePush()) && ok;
  }
  if (kinds.includes('crew') && crew.local) {
    if (on) { try { await enableCrewPush(); } catch { ok = false; } } else ok = (await disableCrewPush()) && ok;
  }
  return ok ? null : 'set.notify.offline';
}
let notifyBusy = false;
function notifyBody(refresh) {
  const state = notifyState(), kinds = Object.keys(state);
  const row = (label, value, which) => h('div', { class: 'field', 'data-notify': which.length > 1 ? 'all' : which[0] }, h('label', { text: label }),
    segmented({ label, value: value ? 'yes' : 'no', options: [{ value: 'yes', label: t('set.yes') }, { value: 'no', label: t('set.no') }], onChange: async (v) => {
      if (notifyBusy) { refresh(); return; }
      notifyBusy = true;
      try { const msg = await setNotify(which, v === 'yes'); if (msg) showToast({ message: t(msg), duration: 5000 }); }
      finally { notifyBusy = false; refresh(); }
    } }));
  return [
    row(t('set.notify.all'), Object.values(state).some(Boolean), kinds),
    ...kinds.map((k) => row(t(`set.notify.${k}`), state[k], [k])),
  ];
}

/** Asked once, on an app start, to people whose notifications are already on (OUR DESIGN, Elia 24.12: a message for a new version goes only
 *  to those who said yes). Showing it counts as asked: closing it without an answer means no, and the window has the switch. */
export async function maybeAskUpdatePush() {
  const signedIn = !!(await getSession().catch(() => null));
  const { updates: _, ...kinds } = notifyState();
  const busy = !!store.draft || !!document.querySelector('.overlay') || !(location.hash === '' || location.hash.startsWith('#/workout'));
  const permission = typeof Notification !== 'undefined' ? Notification.permission : 'default';
  if (!shouldAskUpdatePush({ signedIn, permission, choice: getSettings().updatePush, kinds, busy })) return;
  await updateSettings({ updatePush: false });
  const yes = async () => {
    sheet.close();
    const msg = await setNotify(['updates'], true);
    if (msg) showToast({ message: t(msg), duration: 5000 });
  };
  const sheet = openSheet({ title: t('update.ask.title'), content: h('div', { class: 'stack' },
    h('p', { class: 'row-sub', text: t('update.ask.body') }),
    button({ label: t('update.ask.yes'), block: true, onClick: yes }),
    button({ label: t('update.ask.no'), variant: 'secondary', block: true, onClick: () => sheet.close() })) });
}

/** A settings row opens one small sheet (OUR DESIGN, Elia 17.12: a shorter Settings screen). build(refresh) -> the sheet's children; refresh redraws the sheet and the screen behind it. */
function settingsSheet(title, build, redrawScreen) {
  const body = h('div', { class: 'stack' });
  const fill = () => body.replaceChildren(...build(refresh).filter(Boolean));
  const refresh = () => { fill(); redrawScreen?.(); };
  fill();
  return openSheet({ title, content: body });
}

function restSummary(s) {
  const on = [s.restSound !== false ? t('set.rest.s.sound') : null, s.restVibrate !== false ? t('set.rest.s.vibrate') : null, s.restPush !== false ? t('set.rest.s.push') : null].filter(Boolean);
  return on.length ? on.join(' · ') : t('set.no');
}
const pauseDate = (key) => formatDate(new Date(`${key}T12:00:00`).getTime(), { day: 'numeric', month: 'short' });

/** Pause mode (OUR DESIGN, improvements doc 4.3): up to 14 days, twice a calendar year; the rank bonus does not fade inside it. Now one sheet (17.12). */
function pauseBody(refresh) {
  const today = todayKey();
  const pauses = getSettings().pauses ?? [];
  const on = activePause(pauses, today);
  const can = canStartPause(pauses, today);
  const save = async (next) => { await updateSettings({ pauses: next }); recompute(); refresh(); };
  let days = PAUSE_MAX_DAYS;
  return [
    h('p', { class: 'row-sub', text: t('set.pause.hint', { n: PAUSE_MAX_DAYS, k: PAUSE_MAX_PER_YEAR }) }),
    on ? h('p', { class: 'pause-on', text: t('set.pause.on', { date: pauseDate(on.to) }) }) : null,
    on ? button({ label: t('set.pause.end'), variant: 'secondary', block: true, onClick: () => save(endPause(getSettings().pauses, todayKey())) }) : null,
    !on && can.ok ? miniStepper({ label: t('set.pause.days'), value: days, min: 1, max: PAUSE_MAX_DAYS, onChange: (v) => { days = v; } }) : null,
    !on && can.ok ? button({ label: t('set.pause.go'), block: true, onClick: async () => { await save(startPause(getSettings().pauses, todayKey(), days)); showToast({ message: t('set.pause.started') }); } }) : null,
    !on && !can.ok ? h('p', { class: 'row-sub', text: t('set.pause.used') }) : null,
    h('p', { class: 'row-sub', text: t('set.pause.count', { n: pausesUsed(pauses, today), k: PAUSE_MAX_PER_YEAR }) }),
  ];
}
