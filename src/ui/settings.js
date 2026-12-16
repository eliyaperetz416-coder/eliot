import { h } from './dom.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { button, list, listRow, openSheet, segmented, showToast, backLink, miniStepper } from './components.js';
import { activePause, canStartPause, startPause, endPause, pausesUsed, PAUSE_MAX_DAYS, PAUSE_MAX_PER_YEAR } from '../core/pause.mjs';
import { formatDate } from './format.js';
import { getSettings, updateSettings } from './storage.js';
import { GAME_PARTS } from '../core/settings.mjs';
import { exportBackup, resetAll } from './backup.js';
import { openImportSheet } from './import-history.js';
import { recompute, todayKey } from './store.js';
import { APP_VERSION } from '../version.js';
import { retireLink } from './link-state.js';
import { getSession, signOut, authFetch, startGoogleSignIn } from './auth.js';
import { signedInWithin, REAUTH_S } from '../core/pkce.mjs';
import { syncNow, syncState, onSync } from './sync.js';
import { usageOf, WARN_AT } from '../core/sync.mjs';
import { dbGet, dbPut, dbDelete } from './db.js';
import { enablePush, setRestPush } from './push.js';
import { morningMessages, cleanCustom, CASES, TITLE_MAX, BODY_MAX, WORKOUT_TOKENS } from '../core/morning.mjs';
import { crew, leaveCrew, enablePush as enableCrewPush } from './crew-state.js';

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
        listRow({ title: t('set.account.signout'), icon: 'refresh', onClick: async () => {
          if (session && (await syncNow()) !== 'ok') { showToast({ message: t('set.signout.unsaved'), duration: 6000 }); return; } // save first: nothing may be left only on this phone
          await signOut();
          await dbPut('kv', false, 'onboarded').catch(() => {});
          location.hash = ''; location.reload();
        } }),
      ]),

      h('div', { class: 'section-label', text: t('set.training') }),
      h('div', { class: 'field' }, h('label', { text: t('set.goal') }),
        segmented({ label: t('set.goal'), value: String(s.weeklyGoal ?? 3), onChange: async (v) => { await updateSettings({ weeklyGoal: Number(v) }); recompute(); draw(); }, options: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: String(n), label: String(n) })) })),
      h('div', { class: 'field' }, h('label', { text: t('set.busy') }),
        segmented({ label: t('set.busy'), value: ['quiet', 'busy'].includes(s.gymBusy) ? s.gymBusy : 'normal', onChange: async (v) => { await updateSettings({ gymBusy: v }); draw(); }, options: ['quiet', 'normal', 'busy'].map((v) => ({ value: v, label: t(`set.busy.${v}`) })) }),
        h('p', { class: 'row-sub', text: t('set.busy.hint') })),
      h('div', { class: 'field' }, h('label', { text: t('set.autoweight') }),
        segmented({ label: t('set.autoweight'), value: s.autoRoutineWeight === false ? 'off' : 'on', onChange: async (v) => { await updateSettings({ autoRoutineWeight: v === 'on' }); draw(); }, options: [{ value: 'on', label: t('set.autoweight.on') }, { value: 'off', label: t('set.autoweight.off') }] })),
      h('div', { class: 'section-label', text: t('set.rest') }),
      h('div', { class: 'field' }, h('label', { text: t('set.rest.sound') }), yesNo(t('set.rest.sound'), 'restSound')),
      h('div', { class: 'field' }, h('label', { text: t('set.rest.vibrate') }), yesNo(t('set.rest.vibrate'), 'restVibrate')),
      h('div', { class: 'field' }, h('label', { text: t('set.rest.push') }), yesNo(t('set.rest.push'), 'restPush', (on) => setRestPush(on))),

      h('div', { class: 'section-label', text: t('set.morning') }),
      h('div', { class: 'field' }, h('label', { text: t('set.morning') }), yesNo(t('set.morning'), 'morningReminder', () => draw())),
      s.morningReminder === false ? null : h('div', { class: 'field' }, h('label', { for: 'morning-time', text: t('set.morning.time') }),
        h('div', { class: 'field-box' }, (() => {
          const el = h('input', { class: 'text-input', type: 'time', id: 'morning-time', value: s.morningTime ?? '08:00', step: 300, dir: 'ltr' });
          el.addEventListener('change', async () => { if (/^\d{2}:\d{2}$/.test(el.value)) await updateSettings({ morningTime: el.value }); });
          return el;
        })())),
      s.morningReminder === false ? null : list([listRow({ title: t('set.morning.edit'), icon: 'edit', onClick: () => morningTextSheet(draw) })]),

      h('div', { class: 'section-label', text: t('set.look') }),
      h('div', { class: 'field' }, h('label', { text: t('set.language') }),
        segmented({ label: t('set.language'), value: getLanguage(), onChange: (l) => onLanguage(l), options: [{ value: 'he', label: t('lang.he'), lang: 'he' }, { value: 'en', label: t('lang.en'), lang: 'en' }] })),
      h('div', { class: 'field' }, h('label', { text: t('set.theme') }),
        segmented({ label: t('set.theme'), value: ['marble', 'midnight'].includes(s.theme) ? s.theme : 'dark', onChange: async (v) => { await updateSettings({ theme: v }); draw(); }, options: [{ value: 'dark', label: t('set.theme.dark') }, { value: 'midnight', label: t('set.theme.midnight') }, { value: 'marble', label: t('set.theme.marble') }] })),
      h('div', { class: 'field' }, h('label', { text: t('set.accent') }),
        segmented({ label: t('set.accent'), value: s.rankAccent === true ? 'rank' : 'fixed', onChange: async (v) => { await updateSettings({ rankAccent: v === 'rank' }); draw(); }, options: [{ value: 'fixed', label: t('set.accent.fixed') }, { value: 'rank', label: t('set.accent.rank') }] })),
      h('div', { class: 'field' }, h('label', { text: t('set.motion') }),
        segmented({ label: t('set.motion'), value: s.reducedMotion ? 'on' : 'off', onChange: async (v) => { await updateSettings({ reducedMotion: v === 'on' }); draw(); }, options: [{ value: 'off', label: t('set.motion.off') }, { value: 'on', label: t('set.motion.on') }] })),

      h('div', { class: 'section-label', text: t('set.simple') }),
      h('div', { class: 'field' }, h('label', { text: t('set.simple.mode') }),
        segmented({ label: t('set.simple.mode'), value: GAME_PARTS.every((k) => s[k] === false) ? 'simple' : GAME_PARTS.every((k) => s[k] !== false) ? 'all' : 'custom',
          onChange: async (v) => { if (v === 'custom') return; await updateSettings(Object.fromEntries(GAME_PARTS.map((k) => [k, v === 'all']))); draw(); },
          options: [{ value: 'all', label: t('set.simple.all') }, { value: 'simple', label: t('set.simple.on') }] }),
        h('p', { class: 'row-sub', text: t('set.simple.hint') })),
      ...GAME_PARTS.map((k) => h('div', { class: 'field' }, h('label', { text: t(`set.simple.${k}`) }),
        yesNo(t(`set.simple.${k}`), k, () => draw()))),

      h('div', { class: 'section-label', text: t('set.stretch') }),
      h('div', { class: 'field' }, h('label', { text: t('set.stretch.after') }), yesNo(t('set.stretch.after'), 'stretchAfter'), h('p', { class: 'row-sub', text: t('set.stretch.hint') })),

      pauseSection(draw),

      h('div', { class: 'section-label', text: t('set.perm') }),
      list([
        listRow({ title: t('set.perm.notify'), icon: 'bolt', onClick: async () => {
          const r = await enablePush();
          if (r === 'on' && crew.local) { try { await enableCrewPush(); } catch { /* the crew switch stays in the crew settings */ } }
          showToast({ message: t(r === 'on' ? 'set.perm.on' : r === 'denied' ? 'set.perm.denied' : r === 'unsupported' ? 'set.perm.unsupported' : 'set.delete.failed'), duration: 5000 });
        } }),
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


/** Pause mode (OUR DESIGN, improvements doc 4.3): up to 14 days, twice a calendar year; the rank bonus does not fade inside it. */
function pauseSection(draw) {
  const today = todayKey();
  const pauses = getSettings().pauses ?? [];
  const on = activePause(pauses, today);
  const can = canStartPause(pauses, today);
  const save = async (next) => { await updateSettings({ pauses: next }); recompute(); draw(); };
  const dateText = (key) => formatDate(new Date(`${key}T12:00:00`).getTime(), { day: 'numeric', month: 'short' });
  const startSheet = () => {
    let days = PAUSE_MAX_DAYS;
    const sh = openSheet({ title: t('set.pause.start'), content: h('div', { class: 'stack' },
      h('p', { text: t('set.pause.sheet') }),
      miniStepper({ label: t('set.pause.days'), value: days, min: 1, max: PAUSE_MAX_DAYS, onChange: (v) => { days = v; } }),
      button({ label: t('set.pause.go'), block: true, onClick: async () => { sh.close(); await save(startPause(getSettings().pauses, todayKey(), days)); showToast({ message: t('set.pause.started') }); } }),
      button({ label: t('common.cancel'), variant: 'ghost', block: true, onClick: () => sh.close() })) });
  };
  return h('div', { class: 'pause-section' },
    h('div', { class: 'section-label', text: t('set.pause') }),
    h('div', { class: 'field' },
      h('p', { class: 'row-sub', text: t('set.pause.hint', { n: PAUSE_MAX_DAYS, k: PAUSE_MAX_PER_YEAR }) }),
      on ? h('p', { class: 'pause-on', text: t('set.pause.on', { date: dateText(on.to) }) }) : null,
      on ? button({ label: t('set.pause.end'), variant: 'secondary', block: true, onClick: () => save(endPause(getSettings().pauses, todayKey())) })
        : can.ok ? button({ label: t('set.pause.start'), variant: 'secondary', block: true, onClick: startSheet })
        : h('p', { class: 'row-sub', text: t('set.pause.used') }),
      h('p', { class: 'row-sub', text: t('set.pause.count', { n: pausesUsed(pauses, today), k: PAUSE_MAX_PER_YEAR }) })));
}
