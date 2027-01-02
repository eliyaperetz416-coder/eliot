import { bottomDrift } from './core/viewport.mjs';
import { reloadIfMixed } from './ui/mixcheck.js';
import { DEFAULT_LANG, DIR, LANGS, setDictionaries, setGender, setLanguage, t } from './core/i18n.mjs';
import { identityOf } from './core/profile.mjs';
import { setReady, applyUpdate, watchForUpdates, onUpdate, update } from './ui/update-state.js';
import { APP_VERSION } from './version.js';
import { THEMES, inkFor, hexToRgb, readableOn, accentSource } from './core/themes.mjs';
import { tierFor, TIER_COLORS, GREEK_GOD_GRADIENT } from './core/ranks.mjs';
import { buildScreens } from './ui/screens.js';
import { tabBar, showToast, backLink, button } from './ui/components.js';
import { loadSettings, requestPersistence, getSettings, updateSettings, onSettings } from './ui/storage.js';
import { loadData, data } from './ui/data.js';
import { initStore, store, saveProfile, subscribe, onAchievements } from './ui/store.js';
import { onboarding, otherAccountScreen } from './ui/onboarding.js';
import { initRestTimer, refreshRestTimer } from './ui/rest-timer.js';
import { keepAwake } from './ui/wakelock.js';
import { initCrew, onCrew, crew, startCrewWatcher } from './ui/crew-state.js';
import { retireLink } from './ui/link-state.js';
import { syncMorning } from './ui/push.js';
import { h } from './ui/dom.js';
import { completeSignIn, getSession, onAuth, startGoogleSignIn } from './ui/auth.js';
import { startSync, claimPhone, takeOverPhone } from './ui/sync.js';
import { dbGet } from './ui/db.js';
import { LOCKED } from './core/maintenance.mjs';
import { warOn } from './core/war.mjs';
import { warScreen } from './ui/war.js';
import { maintenanceScreen, keepEager } from './ui/maintenance.js';
import { loadNews } from './ui/whats-new.js';
import { scheduleMonthRecap } from './ui/recap.js';
import { watchTitle, edgeSwipeBack } from './ui/feel.js';

const TABS = [
  { id: 'workout', icon: 'bolt' }, { id: 'workouts', icon: 'workout' }, { id: 'ranks', icon: 'progress' }, { id: 'crew', icon: 'chat' }, { id: 'profile', icon: 'profile' },
];
const app = document.getElementById('app');
const nav = document.getElementById('nav-root');
let screens;
let dispose = null;
let currentTab = null;
let session = null, onboarded = false, signInFailed = false;
/** Android's install prompt, kept for the install step of the first run (OUR DESIGN, spec 4.5). */
let installPrompt = null;
// iPhone shows a pressed state (:active) only when the page listens for touches: every tap now answers at once (OUR DESIGN, 07.12)
document.addEventListener('touchstart', () => {}, { passive: true });
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
let navFrom = -1; // the tab the bubble stood on: it glides from there to the new one (design round 4)
const drawNav = () => {
  const on = store.profile && TABS.some((x) => x.id === currentTab);
  nav.replaceChildren(on ? tabBar({ tabs: TABS, current: currentTab, from: navFrom, badges: { crew: crew.unread > 0 && 'crew.unread.label', workout: !!store.draft && currentTab !== 'workout' && 'tab.workout.open' } }) : '');
  navFrom = on ? TABS.findIndex((x) => x.id === currentTab) : -1;
};

const lang2 = () => document.documentElement.lang;
/** Colours (OUR DESIGN, redesign): the chosen theme (dark / marble, src/core/themes.mjs); a colour bought in the shop and
 *  equipped replaces the accent, and "accent by rank" (Settings) puts the current tier's colour above both. iOS "increase contrast" and "reduce transparency" still win. */
function applyTheme() {
  const name = Object.hasOwn(THEMES, getSettings().theme) ? getSettings().theme : 'dark';
  const p = THEMES[name];
  const equipped = data().shop.cosmetics.find((c) => c.id === store.game.inventory.equipped.theme);
  const tr = store.overall && !store.overall.pending ? tierFor(store.overall.rating) : null; // the same rank Today's crest shows
  const tierColor = !tr || tr.unranked ? null : (tr.tier === 'greekgod' ? GREEK_GOD_GRADIENT[1] : TIER_COLORS[tr.tier]);
  const accent = readableOn(accentSource({ themeAccent: p.accent, equippedHex: equipped?.hex, rankAccent: getSettings().rankAccent === true, tierColor }), p); // the accent is also text: dark enough on marble, light enough on dark
  const more = matchMedia('(prefers-contrast: more)').matches;
  const solid = more || matchMedia('(prefers-reduced-transparency: reduce)').matches;
  const html = document.documentElement;
  html.dataset.theme = name;
  const vars = {
    '--bg': p.bg, '--surface-1': p.surface1, '--surface-2': p.surface2, '--surface-3': p.surface3,
    '--line': more ? (p.scheme === 'dark' ? 'rgb(255 255 255 / .28)' : 'rgb(28 26 23 / .4)') : p.line,
    '--text': p.text, '--text-dim': more ? p.text : p.textDim, '--text-mute': more ? p.text : p.textMute,
    '--accent-rgb': hexToRgb(accent), '--accent-ink': inkFor(accent), '--silver': p.silver,
    '--material': solid ? p.glassSolid : p.glass, '--material-thick': solid ? p.glassSolid : p.glassThick, '--material-edge': p.glassEdge, '--material-solid': p.glassSolid,
  };
  for (const [k, v] of Object.entries(vars)) html.style.setProperty(k, v);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', p.metaColor);
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', p.scheme);
}

function applyDocument() {
  const lang = document.documentElement.lang;
  document.documentElement.dir = DIR[lang];
  document.documentElement.dataset.motion = getSettings().reducedMotion ? 'reduce' : '';
  document.title = t('app.name');
}

function route() {
  const [id, param] = (location.hash.replace(/^#\//, '') || 'workout').split('?')[0].split('/');
  return Object.hasOwn(screens, id) ? { id, param } : { id: 'workout' }; // own screens only: '#/constructor' must not count (v1.51.2)
}

/** Feel (OUR DESIGN, 07.12, "smooth and warm"): where you were on each screen, so going back lands on the same spot, and
 *  which way you moved (deeper, back, another tab), so the new screen slides in from the right side. */
const trail = []; // hashes of the screens on the way here, newest last
const scrollAt = new Map(); // hash -> scrollY when you left it
let shownHash = null;
let lastTab = null;
/* Screens stay alive (OUR DESIGN, round 7; Elia: "every time you open a page or go back it gets stuck and loads again").
   Like iOS, going back shows the very same screen you left, instantly and with nothing
   re-animating, as long as nothing in your data or settings changed since. Screens with live parts (_dispose) are
   always drawn fresh. */
const alive = new Map(); // hash -> { el, gen, at }
let dataGen = 0;
const ALIVE_MS = 5 * 60 * 1000;
function keepAlive(hash, el) {
  if (!el || el._dispose || !el.classList?.contains('screen')) return;
  alive.delete(hash); alive.set(hash, { el, gen: dataGen, at: Date.now() });
  while (alive.size > 8) alive.delete(alive.keys().next().value);
}
function revive(hash) {
  const a = alive.get(hash); alive.delete(hash);
  return a && a.gen === dataGen && Date.now() - a.at < ALIVE_MS ? a.el : null;
}

/* Design round 4 (OUR DESIGN, Elia: "it should feel like an app, not a landing page"): moving to another screen is a real
   push, like iOS. The browser takes a picture of the old screen and the new one slides in over it while the old one slides
   away and dims (View Transitions; iPhone with iOS 18+). The tab bar stays put. Older phones keep the short slide below. */
const motionOff = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
function render() {
  const hash = location.hash || '#/workout';
  const root = document.documentElement;
  const swiped = root.dataset.noVt === '1'; delete root.dataset.noVt; // an edge swipe already moved the screen by hand
  const moving = shownHash !== null && hash !== shownHash && hash.split('?')[0] !== shownHash.split('?')[0];
  // automated tests drive the app by changing the address and read the new screen at once; the transition draws it one frame
  // later, so it is off under automation unless a test asks for it (tests/ui.smoke.mjs "screen push")
  const vtOk = !navigator.webdriver || window.__forceVt === true;
  if (moving && !swiped && vtOk && document.startViewTransition && !motionOff() && store.profile && onboarded) {
    root.dataset.vt = trail.length > 1 && trail[trail.length - 2] === hash ? 'back' : 'in'; // refined to 'tab' inside
    const vt = document.startViewTransition(() => renderNow());
    vt.ready.catch(() => {}); vt.updateCallbackDone.catch((e) => console.error(e)); // a skipped transition (a newer one started) is normal
    vt.finished.catch(() => {}).finally(() => { delete root.dataset.vt; });
    return;
  }
  renderNow();
}
function renderNow() {
  // Security nightly 2026-12-18 (OUR DESIGN): a screen's clean-up that throws must never block the next screen
  const prevDispose = dispose; dispose = null;
  try { prevDispose?.(); } catch (e) { console.warn('dispose failed', e); }
  const hash = location.hash || '#/workout';
  if (shownHash !== null) scrollAt.set(shownHash, window.scrollY);
  const same = hash === shownHash;
  const back = !same && trail.length > 1 && trail[trail.length - 2] === hash;
  if (back) trail.pop(); else if (!same) trail.push(hash);
  if (trail.length > 40) trail.splice(0, trail.length - 40);
  // Sign-in is needed once (spec 4.1); the privacy page stays readable from the sign-in screen. After that the app never
  // locks on a lost session: it keeps working on this phone and offers to sign in again (banner below).
  if ((!store.profile || !onboarded) && route().id !== 'privacy') {
    app.replaceChildren(onboarding({ onLanguage: changeLanguage, onDone: finishOnboarding, installPrompt: () => installPrompt, signInFailed }));
    signInFailed = false;
    nav.replaceChildren();
    return;
  }
  const { id, param } = route();
  const leaving = app.firstElementChild;
  if (!same && shownHash !== null) keepAlive(shownHash, leaving);
  // only on the way back, and never Today (its bell, greeting and plan follow the clock and things outside the data)
  let el = back && !hash.startsWith('#/workout') ? revive(hash) : null;
  const revived = !!el;
  if (revived) { el.classList.remove('screen-in', 'screen-back', 'screen-tab', 'vt-in'); el.classList.add('screen-still'); }
  else try { el = screens[id](param); }
  catch (err) { // a screen that crashes must never leave a black page: offer a way out (OUR DESIGN); the data is safe in the account
    console.error(err);
    el = h('main', { class: 'screen' },
      h('h1', { class: 'display', text: t('crash.title') }), h('p', { class: 'row-sub', text: t('crash.body') }),
      h('div', { class: 'stack' },
        button({ label: t('crash.home'), block: true, onClick: () => { location.hash = '#/profile'; } })));
  }
  dispose = el._dispose ?? null;
  if (!session && !revived) el.prepend(h('div', { class: 'card card-accent signin-banner', role: 'status' },
    h('p', { text: t('sync.banner') }), button({ label: t('sync.banner.go'), icon: 'refresh', onClick: () => startGoogleSignIn() })));
  app.replaceChildren(el);
  const tab = { exercises: 'workouts', exercise: 'workouts', custom: 'workouts', requests: 'workouts', routines: 'workouts', routine: 'workouts', plans: 'workouts', plan: 'workouts', schedule: 'workouts', wods: 'workouts', wod: 'workouts', history: 'workouts', achievements: 'profile', settings: 'profile', calendar: 'profile', numbers: 'profile', privacy: 'profile', result: 'workout', progress: 'ranks', ladder: 'ranks', weakest: 'ranks', card: 'ranks', shop: 'profile', }[id] ?? id;
  currentTab = tab;
  // Safety net: every sub-screen (any screen that is not a tab root) has a way back, even in empty/error states.
  if (!revived && id !== tab && !el.querySelector('.back-link')) el.prepend(backLink(`#/${tab}`, t(`tab.${tab}`)));
  drawNav();
  syncUpdateToast();
  keepAwake(!!store.draft);
  // same screen drawn again (an update, a sync): stay where you are; back: the spot you left; anything else: the top
  const y = same || back || revived ? (scrollAt.get(hash) ?? 0) : 0;
  window.scrollTo(0, y);
  const sameScreen = shownHash !== null && hash.split('?')[0] === shownHash.split('?')[0]; // a tab inside the screen (?tab=)
  const viaVt = !!document.documentElement.dataset.vt;
  if (same || sameScreen || revived) el.classList.add('screen-still'); // drawn again in place / its own tabs / kept alive: no movement
  else if (shownHash !== null) {
    if (viaVt) { // the transition moves the whole screen: it arrives complete, its parts do not fade in again on top of it
      document.documentElement.dataset.vt = back ? 'back' : (tab !== lastTab ? 'tab' : 'in');
      el.classList.add(back ? 'screen-still' : 'vt-in');
    } else el.classList.add(back ? 'screen-back' : (tab !== lastTab ? 'screen-tab' : 'screen-in')); // older phones: a short slide or fade
  }
  lastTab = tab;
  shownHash = hash;
  watchTitle(el);
}

async function changeLanguage(lang) {
  setLanguage(lang);
  document.documentElement.lang = lang;
  applyDocument();
  render();
  refreshRestTimer();
  updateSettings({ lang });
}

async function finishOnboarding(result) {
  if (result) await saveProfile(result.profile, result.weight);
  onboarded = true;
  applyTheme();
  location.hash = '#/workout';
  render();
}

async function boot() {
  const [he, en, hef] = await Promise.all([...LANGS, 'he-f'].map((l) => fetch(`src/data/i18n/${l}.json`).then((r) => r.json())));
  setDictionaries({ he, en, 'he-f': hef });
  const settings = await loadSettings();
  // Security nightly 2026-12-25 (OUR DESIGN): first sign in and check whose data this phone holds; only then read it
  const back = await completeSignIn();
  session = await getSession();
  const owner = await claimPhone(session);
  if (owner === 'switched') return;
  if (owner === 'other') { showOtherAccount(settings.lang); return; }
  await loadData();
  await initStore();
  await initCrew();
  await loadNews();
  retireLink(); // Habit Coach is gone: close an old link in the background
  // back from signing in again to delete the account: straight to Settings, where the delete sheet opens again
  if (back === 'ok' && (await dbGet('kv', 'reauth-delete').catch(() => null))) location.hash = '#/settings';
  signInFailed = back === 'error' && !session; // a stray ?error= in the address while signed in is not a failed sign-in
  onboarded = !!(await dbGet('kv', 'onboarded').catch(() => null));
  onAuth((s) => { const was = !!session; session = s; if (was !== !!s) render(); });
  // the morning reminder follows the week plan, the saved workouts' names, its time and the language (sent only when changed)
  // "How do you identify?" (v1.53): the Hebrew speaks to her in the feminine, or mixes both for "prefer not to say". OUR DESIGN.
  const followGender = () => setGender(identityOf(store.profile));
  followGender(); subscribe(followGender);
  let morningTimer = null;
  const morningSoon = () => { clearTimeout(morningTimer); morningTimer = setTimeout(syncMorning, 2000); };
  subscribe(morningSoon); onSettings(morningSoon); morningSoon();
  // Elia 11.12: a new phone starts in English whatever its own language (OUR DESIGN); the sign-in screen has the switch to Hebrew.
  // A language already picked (settings, or the profile from the first run) is kept.
  const lang = [settings.lang, store.profile?.lang].find((l) => LANGS.includes(l)) ?? DEFAULT_LANG;
  setLanguage(lang);
  document.documentElement.lang = lang;
  screens = buildScreens({ onLanguage: changeLanguage });
  applyDocument();
  applyTheme();
  // iPhone home-screen app: iOS can report the screen shorter by the status bar's height and draws nothing in the strip
  // that is left at the bottom (only the page colour). Then the bar sits at the very edge and casts no shadow into it.
  const markShort = () => {
    const tall = Math.max(screen.width, screen.height);
    const short = navigator.standalone === true && innerHeight > innerWidth && tall - innerHeight >= 30;
    document.documentElement.dataset.shortvp = short ? '1' : '';
  };
  markShort();
  addEventListener('resize', markShort); visualViewport?.addEventListener('resize', markShort);
  // the floating bar riding up with the scroll after a call / the keyboard (iOS): put the bottom layers back on the edge
  let driftFrame = 0;
  const fixDrift = () => { cancelAnimationFrame(driftFrame); driftFrame = requestAnimationFrame(() => {
    const d = bottomDrift(window.visualViewport, innerHeight);
    document.documentElement.style.setProperty('--vv-drift', `${d}px`);
  }); };
  fixDrift();
  for (const ev of ['resize', 'scroll']) { visualViewport?.addEventListener(ev, fixDrift); addEventListener(ev, fixDrift, { passive: true }); }
  document.addEventListener('visibilitychange', fixDrift);
  // iOS "increase contrast" / "reduce transparency" switched while the app is open take effect at once
  for (const q of ['(prefers-contrast: more)', '(prefers-reduced-transparency: reduce)']) matchMedia(q).addEventListener?.('change', applyTheme);
  render();
  edgeSwipeBack();
  initRestTimer(document.getElementById('rest-root'));
  onAchievements((list, reward) => showToast({ message: t('ach.toast', { name: list.map((a) => (lang2() === 'he' ? a.nameHe : a.nameEn)).join(', '), n: reward }) }));
  let hadDraft = !!store.draft;
  subscribe(() => {
    dataGen++;
    applyTheme();
    if (!!store.draft !== hadDraft) { hadDraft = !!store.draft; if (store.profile && route().id === 'workout') render(); else drawNav(); }
  });
  onSettings((next) => {
    dataGen++;
    if (next.lang && next.lang !== document.documentElement.lang) { setLanguage(next.lang); document.documentElement.lang = next.lang; refreshRestTimer(); }
    applyDocument(); applyTheme();
  });
  onCrew(() => { dataGen++; drawNav(); });
  startCrewWatcher();
  // Wartime, finishing a workout that was open: once it is saved (or dropped), the next screen is the closed one again.
  // On the change of address only, so saving itself is never cut in the middle.
  if (warOn()) window.addEventListener('hashchange', () => { if (!store.draft && route().id !== 'result') { finishing(false); location.reload(); } });
  window.addEventListener('hashchange', render);
  onUpdate(() => { dataGen++; if (!store.draft && (location.hash === '' || location.hash.startsWith('#/workout'))) render(); }); // the bell on Today gets its dot (never mid-workout)
  document.documentElement.dataset.ready = '1';
  requestPersistence();
  if (store.profile && onboarded) scheduleMonthRecap(); // days 1 to 3: the recap of the month that ended opens by itself, once
  registerServiceWorker();
  if (session) startSync();
}

/** Another account's unsaved data is on this phone: nothing else is loaded, drawn or synced. */
function showOtherAccount(saved) {
  const lang = LANGS.includes(saved) ? saved : DEFAULT_LANG;
  setLanguage(lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = DIR[lang];
  document.title = t('app.name');
  nav.replaceChildren();
  app.replaceChildren(otherAccountScreen({ session, onErase: () => takeOverPhone(session) }));
  document.documentElement.dataset.ready = '1';
  registerServiceWorker();
}

/* The "new version" notice (OUR DESIGN, Elia 1.1): it never covers a live workout and it can be closed. The card behind the
   bell stays. It is hidden only on the workout tab, so a forgotten unfinished workout does not hide updates for ever. */
let updateToast = null, closedFor = null; // closedFor: the waiting version whose notice the person closed
function syncUpdateToast() {
  const waiting = update.ready ? update.reg?.waiting : null;
  const show = !!waiting && waiting !== closedFor && !(store.draft && currentTab === 'workout');
  if (show && !updateToast) {
    updateToast = showToast({ message: t('update.ready'), actionLabel: t('update.reload'), duration: 0, onAction: () => applyUpdate(), onClose: () => { closedFor = update.reg?.waiting; updateToast = null; } });
  } else if (!show && updateToast) { updateToast.remove(); updateToast = null; }
}
onUpdate(syncUpdateToast);

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // v1.52: a downloaded update is announced (a notice + a card behind the bell), and installs even without internet
  const ready = (reg) => setReady(reg); // the notice follows (syncUpdateToast), and the card behind the bell
  // the new worker asks open pages for their version: an answer means this page will show the notice (old pages never answer,
  // so the worker takes over by itself and nobody is left on an old version)
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'VERSION?' && e.ports?.[0]) e.ports[0].postMessage({ type: 'VERSION', version: APP_VERSION });
    if (e.data?.type === 'GO' && typeof e.data.hash === 'string') location.hash = e.data.hash;
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) ready(reg);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) ready(reg);
      });
    });
    watchForUpdates(reg);
  }).catch(() => { /* offline support is optional; app still runs */ });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return; reloading = true; location.reload();
  });
}

// Zoom: two-finger pinch stays on (accessibility, IS 5568 / WCAG 1.4.4); accidental double-tap zoom is off through
// `touch-action: manipulation` in base.css (chosen by Elia, v1.47).

/** A failed first request (bad network, a busy server) must never leave a black page: try again a few times, then say so (OUR DESIGN). */
// Launch day lock (spec section 3): only the dictionaries load, then the lock screen. Data, store, crew and the account
// are never touched while locked.
/** The language this phone already picked, read straight from the saved settings (the lock screen opens before they load). */
function savedLanguage() {
  try { const l = JSON.parse(localStorage.getItem('dg.settings'))?.lang; return LANGS.includes(l) ? l : null; } catch { return null; }
}

async function bootClosed(screen) {
  const [he, en] = await Promise.all(LANGS.map((l) => fetch(`src/data/i18n/${l}.json`).then((r) => r.json())));
  setDictionaries({ he, en });
  const draw = (lang) => {
    setLanguage(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = DIR[lang];
    document.title = t('app.name');
    app.replaceChildren(screen({ onSwitch: () => draw(lang === 'he' ? 'en' : 'he') }));
  };
  draw(savedLanguage() ?? DEFAULT_LANG);
  nav.replaceChildren();
  document.getElementById('rest-root').replaceChildren();
  document.documentElement.dataset.ready = '1';
  keepEager();
}

// Wartime (OUR DESIGN, core/war.mjs): the app is closed, but a workout that was already open can be finished and saved.
const FINISH = 'dg.war.finish';
function finishing(on) {
  try { if (on === true) sessionStorage.setItem(FINISH, '1'); else if (on === false) sessionStorage.removeItem(FINISH); return sessionStorage.getItem(FINISH) === '1'; } catch { return false; }
}
function openWorkout() {
  try { return !!localStorage.getItem('dg.draft'); } catch { return false; }
}
const bootWar = () => bootClosed((props) => warScreen({ ...props, onFinish: openWorkout() ? () => { finishing(true); location.hash = '#/workout'; location.reload(); } : null }));
const bootOpen = () => (LOCKED ? bootClosed(maintenanceScreen) : warOn() && !(finishing() && openWorkout()) ? bootWar() : boot());

async function start() {
  if (reloadIfMixed()) return; // half old, half new after an update: load again, once (src/ui/mixcheck.js)
  for (let i = 0; i < 3; i++) { // about 3 s in all, well before boot-guard.js (9 s) would reload the page
    try { await bootOpen(); return; } catch (err) { console.error(err); await new Promise((r) => setTimeout(r, 500 * (i + 1))); }
  }
  const retry = h('button', { class: 'btn btn-primary btn-block', type: 'button', onclick: () => location.reload(), text: 'נסה שוב / Try again' });
  app.replaceChildren(h('main', { class: 'screen' }, h('h1', { class: 'display', text: 'Demigod' }),
    h('p', { class: 'row-sub', text: 'לא הצלחנו לפתוח את האפליקציה. הנתונים שלך שמורים. בדוק חיבור ונסה שוב.' }),
    h('p', { class: 'row-sub', text: "Couldn't open the app. Your data is safe. Check your connection and try again." }), retry));
}
start();
