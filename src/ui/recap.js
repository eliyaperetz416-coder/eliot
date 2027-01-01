// Monthly recap (OUR DESIGN, Elia 27.12 and 1.1): the month that ended, on one sheet you scroll. It jumps in by itself on the
// first visit of days 1 to 3, stays behind the bell and on Progress until the 3rd, then is gone until next month. It takes the
// place of the weekly recap. "A bit cinematic": each part rises in as you reach it, numbers count up, the trained days light one
// by one, the record glows, the muscle lights on the body. It only reads saved workouts; it changes nothing.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { emptyState, button, openSheet, showToast } from './components.js';
import { data } from './data.js';
import { muscleMap } from './muscle-map.js';
import { store, todayKey, shownOverall } from './store.js';
import { dbGet, dbPut } from './db.js';
import { getSettings } from './storage.js';
import { monthRecap, recapWindow, previousMonth, nextMonth, rankAtStartOf } from '../core/recap.mjs';
import { cardFileName } from '../core/card.mjs';
import { tierFor, TIER_COLORS } from '../core/ranks.mjs';
import { MAP_COLORS, GROUP_OF_MUSCLE } from '../core/muscles.mjs';
import { handFactor, shownKg } from '../core/load.mjs';
import { formatNum, formatKg, fmtTime } from './format.js';

const KEY = 'recapseen';
let seen = null; // the month whose recap already opened by itself
let loaded = false; // until it was read, the bell shows no dot
const reduced = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const firstDay = () => (getLanguage() === 'he' ? 0 : 1);
const noon = (key) => Date.parse(`${key}T12:00:00Z`);
const monthName = (month) => fmtTime({ month: 'long', timeZone: 'UTC' }, noon(`${month}-15`));
const weekdays = () => Array.from({ length: 7 }, (_, i) => fmtTime({ weekday: 'narrow', timeZone: 'UTC' }, noon(`2023-01-0${1 + ((firstDay() + i) % 7)}`))); // 2023-01-01 was a Sunday
const leading = (month) => (new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1).getDay() - firstDay() + 7) % 7;
const tierText = (tr) => (tr.division ? `${t(`tier.${tr.tier}`)} ${tr.division}` : t(`tier.${tr.tier}`));
// the sign and number are one left-to-right piece, so "+3" never shows as "3+" inside Hebrew text
const signed = (n, max = 1) => (n === 0 ? '=' : `\u2066${n > 0 ? '+' : '−'}${formatNum(Math.abs(n), max)}\u2069`);
const hours = (minutes) => (minutes < 60 ? [minutes, 0, 'month.minutes'] : minutes < 600 ? [Math.round(minutes / 6) / 10, 1, 'month.hours'] : [Math.round(minutes / 60), 0, 'month.hours']);

/** The month on show today, or null: days 1 to 3, and only if that month has a workout. */
export function monthOnShow(today = todayKey()) {
  const m = recapWindow(today);
  return m && !monthRecap(store.workouts, m, data().byId).empty ? m : null;
}
/** The bell has something new: the recap is on show and has not opened yet. */
export const recapUnseen = () => loaded && monthOnShow() != null && seen !== monthOnShow();
async function markSeen(m) { seen = m; try { await dbPut('kv', m, KEY); } catch { /* the recap is never worth an error */ } }

const bigNum = (value, digits = 0, cls = '') => h('bdi', { class: `mr-big display num ${cls}`.trim(), dir: 'ltr', 'data-to': String(value), 'data-digits': String(digits), text: formatNum(value, digits) });
const card = (key, cls, ...kids) => h('section', { class: `mr-card mr-reveal${cls ? ` ${cls}` : ''}`, 'data-part': key }, ...kids);
const label = (text) => h('h3', { class: 'mr-k', text });

function calendarPart(r) {
  let lit = 0;
  return card('days', '', label(t('month.days')),
    h('div', { class: 'mr-cal', role: 'img', 'aria-label': `${t('month.days')}: ${r.current.days}` },
      weekdays().map((d) => h('b', { class: 'mr-wd', 'aria-hidden': 'true', text: d })),
      Array.from({ length: leading(r.month) }, () => h('span', {})),
      r.trained.map((on, i) => h('span', { class: `mr-day${on ? ' on' : ''}`, style: on ? `animation-delay:${0.2 + lit++ * 0.08}s` : null, 'aria-hidden': 'true', text: formatNum(i + 1, 0) }))));
}

function recordPart(r) {
  const rec = r.record, ex = rec && data().byId[rec.exerciseId];
  if (!ex) return null;
  const name = getLanguage() === 'he' ? ex.nameHe : ex.nameEn;
  const kg = rec.weight > 0 ? shownKg(rec.weight, handFactor(ex, getSettings().dumbbellTotal)) : 0;
  const value = kg || rec.reps;
  const sub = kg ? t('month.record.kg', { reps: rec.reps, name }) : t(ex.type === 'time' ? 'month.record.sec' : 'month.record.reps', { name });
  return card('record', 'mr-glow', label(t(rec.isRecord ? 'month.record' : 'month.best')), bigNum(value, Number.isInteger(value) ? 0 : 1, 'mr-huge'), h('p', { class: 'mr-sub', text: sub }));
}

function musclePart(r) {
  const top = r.muscle, muscles = data().muscles;
  if (!top || !muscles) return null;
  const map = muscleMap({ muscles, mode: 'stats', paint: (id) => (GROUP_OF_MUSCLE[id] === top.group ? { fill: MAP_COLORS.primary, role: 'primary' } : { fill: MAP_COLORS.neutral }) });
  return card('muscle', '', label(t('month.muscle')), map, h('p', { class: 'mr-sub', text: t('month.muscle.sets', { group: t(`group.${top.group}`), n: top.sets }) }));
}

function rankPart(r) {
  const byId = data().byId;
  const from = rankAtStartOf(store.workouts, r.month, byId), to = rankAtStartOf(store.workouts, nextMonth(r.month), byId);
  if (to.pending) return null;
  const now = tierFor(to.rating), was = from.pending ? null : tierFor(from.rating);
  if (now.unranked) return null;
  const moved = was && !was.unranked && tierText(was) !== tierText(now);
  const diff = was ? Math.round(to.rating) - Math.round(from.rating) : null;
  return card('rank', diff > 0 || !was ? 'mr-glow' : '', label(t(was ? 'month.rank' : 'month.rank.first')),
    // from the old to the new in reading order: the arrow points left in Hebrew
    h('p', { class: 'mr-rank' }, moved ? [h('bdi', { class: 'mr-was', text: tierText(was) }), h('span', { 'aria-hidden': 'true', text: getLanguage() === 'he' ? '←' : '→' })] : null, h('bdi', { class: 'mr-now', text: tierText(now) })),
    diff == null ? null : h('p', { class: 'mr-sub', text: diff === 0 ? t('month.rank.same') : t('month.rank.points', { n: signed(diff, 0) }) }));
}

function versusPart(r) {
  if (!r.hasPrevious) return null;
  const c = r.current, p = r.previous;
  const row = (key, name, now, was, delta) => h('div', { class: 'mr-vs', 'data-vs': key },
    h('span', { text: name }),
    h('span', { class: 'mr-bars', 'aria-hidden': 'true' }, [now, was].map((v, i) => h('span', { class: `mr-bar${i ? ' was' : ''}` }, h('i', { style: `width:${Math.round((v / Math.max(now, was, 1)) * 100)}%` })))),
    h('b', { class: 'num', text: delta }));
  const dh = Math.round((c.minutes - p.minutes) / 6) / 10;
  return card('versus', '', label(t('month.vs', { month: monthName(previousMonth(r.month)) })),
    row('workouts', t('recap.workouts'), c.workouts, p.workouts, signed(c.workouts - p.workouts)),
    row('time', t('month.time'), c.minutes, p.minutes, dh === 0 ? '=' : `${signed(dh)} ${t('month.h')}`),
    p.volume > 0 ? row('volume', t('month.volume'), c.volume, p.volume, `\u2066${signed(Math.round(((c.volume - p.volume) / p.volume) * 100), 0)}%\u2069`) : null);
}

/** Count up to the number (about a second), once the part is on screen. */
function countUp(el) {
  const to = Number(el.dataset.to), digits = Number(el.dataset.digits);
  if (reduced() || !(to > 0)) return;
  const t0 = performance.now(), dur = 1000, k10 = 10 ** digits;
  const step = (now) => { const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3; el.textContent = formatNum(k < 1 ? Math.round(to * e * k10) / k10 : to, digits); if (k < 1 && el.isConnected) requestAnimationFrame(step); };
  el.textContent = formatNum(0, digits);
  requestAnimationFrame(step);
}

/** Each part waits until it is reached, then rises in, one after the other. Without motion (or an old browser) all are there. */
function reveal(root) {
  const parts = [...root.querySelectorAll('.mr-reveal')];
  if (reduced() || !('IntersectionObserver' in window)) { for (const p of parts) p.classList.add('still'); return; }
  let queued = 0;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      setTimeout(() => { queued = Math.max(0, queued - 1); e.target.classList.add('in'); e.target.querySelectorAll('[data-to]').forEach(countUp); }, queued++ * 140);
    }
  }, { threshold: 0.5 });
  for (const p of parts) io.observe(p);
}

export function openMonthRecap(month = monthOnShow()) {
  if (!month) return null;
  const r = monthRecap(store.workouts, month, data().byId);
  const [time, digits, unit] = hours(r.current.minutes);
  const name = monthName(month), year = month.slice(0, 4);
  const body = h('div', { class: 'month-recap' },
    h('header', { class: 'mr-head mr-reveal' }, h('p', { class: 'mr-title display', text: t('month.title', { month: name }) }), h('p', { class: 'mr-sub', text: year })),
    h('div', { class: 'mr-two' },
      card('workouts', '', label(t('recap.workouts')), bigNum(r.current.workouts)),
      card('time', '', label(t(unit)), bigNum(time, digits))),
    calendarPart(r), recordPart(r), musclePart(r), rankPart(r), versusPart(r),
    h('div', { class: 'mr-reveal' }, button({ label: t('month.share'), icon: 'share', block: true, onClick: () => share(r, name, [time, digits, unit]) })));
  const sheet = openSheet({ title: t('month.sheet'), content: body, tall: true });
  reveal(body);
  return sheet;
}

async function renderCard(r, name, [time, digits, unit]) {
  try { await Promise.all([document.fonts.load('700 54px Cinzel'), document.fonts.load('700 70px Heebo'), document.fonts.load('400 32px Heebo')]); } catch { /* fonts optional */ }
  const W = 1080, H = 1350, rtl = getLanguage() === 'he';
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const o = shownOverall();
  const tier = o && !o.pending ? tierFor(o.rating)?.tier : null;
  const accent = tier ? TIER_COLORS[tier] : '#ffc43d';
  g.fillStyle = '#0a0b12'; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W / 2, 200, 30, W / 2, 200, 760);
  glow.addColorStop(0, `${accent}44`); glow.addColorStop(1, '#0a0b1200');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  g.strokeStyle = `${accent}88`; g.lineWidth = 6; g.beginPath(); g.roundRect(30, 30, W - 60, H - 60, 56); g.stroke();
  g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = 'center';
  g.fillStyle = accent; g.font = '700 50px Cinzel, serif'; g.fillText('DEMIGOD', W / 2, 125);
  g.fillStyle = '#f4f5fa'; g.font = '700 70px Heebo, system-ui, sans-serif'; g.fillText(t('month.share.title', { month: name }), W / 2, 220, W - 160);
  g.fillStyle = '#b0b5cc'; g.font = '400 34px Heebo, system-ui, sans-serif'; g.fillText(r.month.slice(0, 4), W / 2, 275);
  // the month: 7 columns, filled days trained (right to left in Hebrew)
  const gap = 96, x0 = W / 2 - gap * 3, lead = leading(r.month);
  r.trained.forEach((on, i) => {
    const n = lead + i, col = n % 7, x = x0 + (rtl ? 6 - col : col) * gap, y = 365 + Math.floor(n / 7) * 78;
    g.beginPath(); g.arc(x, y, 30, 0, Math.PI * 2);
    if (on) { g.fillStyle = accent; g.fill(); } else { g.strokeStyle = '#3a3f58'; g.lineWidth = 3; g.stroke(); }
    g.direction = 'ltr'; g.fillStyle = on ? '#0a0b12' : '#8a90ab'; g.font = '700 26px Heebo, system-ui, sans-serif'; g.fillText(String(i + 1), x, y + 9);
  });
  const rows = [
    [t('recap.workouts'), formatNum(r.current.workouts, 0)],
    [t(unit), formatNum(time, digits)],
    [t('recap.days'), formatNum(r.current.days, 0)],
    [t('fin.sets'), formatNum(r.current.sets, 0)],
    [t('month.volume'), `${formatNum(r.current.volume, 0)} ${t('unit.kg')}`],
    [t('fin.prs'), formatNum(r.current.prs, 0)],
  ];
  rows.forEach(([lab, val], i) => {
    const col = i % 2, x = col ? W / 2 + 40 : 70, w = W / 2 - 110, y = 830 + Math.floor(i / 2) * 140;
    g.fillStyle = '#151827'; g.beginPath(); g.roundRect(x, y, w, 118, 26); g.fill();
    g.direction = rtl ? 'rtl' : 'ltr'; g.fillStyle = '#f4f5fa'; g.font = '700 52px Heebo, system-ui, sans-serif'; g.fillText(val, x + w / 2, y + 62, w - 30);
    g.direction = rtl ? 'rtl' : 'ltr'; g.fillStyle = '#8a90ab'; g.font = '400 28px Heebo, system-ui, sans-serif'; g.fillText(lab, x + w / 2, y + 100, w - 30);
  });
  g.direction = rtl ? 'rtl' : 'ltr'; g.fillStyle = accent; g.font = '600 34px Heebo, system-ui, sans-serif'; g.fillText(store.profile?.name ?? '', W / 2, H - 70, W - 200);
  return c;
}

async function share(r, name, time) {
  let blob = null;
  try { const cv = await renderCard(r, name, time); blob = await new Promise((res) => cv.toBlob(res, 'image/png')); } catch { blob = null; }
  if (!blob) { showToast({ message: t('share.failed') }); return; }
  const file = new File([blob], cardFileName('month'), { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Demigod' }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: file.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  showToast({ message: t('share.downloaded') });
}

/** The card behind the bell: open it again any time until the 3rd. */
export function recapCard(close, month = monthOnShow()) {
  if (!month) return null;
  return h('section', { class: 'card card-accent stack month-card' },
    h('b', { text: t('month.card.title', { month: monthName(month) }) }),
    h('span', { class: 'row-sub', text: t('month.card.body') }),
    button({ label: t('month.card.open'), icon: 'progress', block: true, onClick: () => { close(); markSeen(month); openMonthRecap(month); } }));
}

function page(...kids) {
  return h('main', { class: 'screen recap' },
    h('a', { class: 'back-link', href: '#/ranks' }, icon('chevron', 'chev back-chev'), t('tab.ranks')),
    h('header', { class: 'screen-head' }, h('h1', { text: t('month.sheet') })),
    h('div', { class: 'stack' }, ...kids));
}
const wait = () => emptyState({ icon: 'progress', title: t('month.wait.title'), body: t('month.wait.body') });

export const recapScreen = () => page(recapCard(() => {}) ?? wait());

/** A look at the recap on any day, only off the real app (the demo, tests). Link: #/recap-preview. Last month, or this month if last month is empty. */
export function recapPreviewScreen() {
  const now = todayKey().slice(0, 7);
  const month = [previousMonth(now), now].find((m) => !monthRecap(store.workouts, m, data().byId).empty);
  return page(month ? button({ label: t('month.card.open'), icon: 'progress', block: true, onClick: () => openMonthRecap(month) }) : wait());
}

let timer = null;
function popUp() {
  const m = monthOnShow();
  if (!m || seen === m || timer) return;
  timer = setTimeout(() => {
    timer = null;
    // never over another sheet, a rank-up, the first-run screens or a workout in progress
    if (store.draft || document.querySelector('.sheet, .overlay, .rankup, .onboarding') || document.hidden) return;
    markSeen(m);
    openMonthRecap(m);
  }, 2500);
}
/** Called once the app is up; an app left open into the 1st gets it when it comes back to the screen. */
export async function scheduleMonthRecap() {
  try { const v = await dbGet('kv', KEY); seen = typeof v === 'string' ? v : null; } catch { seen = null; }
  loaded = true;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') popUp(); });
  popUp();
}
