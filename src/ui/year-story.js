// The year in numbers, jumping in by itself for one week at the end of the year (OUR DESIGN, Elia 21.12, like Spotify's yearly recap):
// from 31 December to 6 January it opens once on its own, a card behind the bell lets you open it again, and after that week it is gone
// until next year. Nothing to dig for, nothing to turn on. It only reads saved workouts, so it never changes ranks, points or drachmas.
import { h } from './dom.js';
import { t } from '../core/i18n.mjs';
import { button, openSheet } from './components.js';
import { data } from './data.js';
import { store, todayKey } from './store.js';
import { dbGet, dbPut } from './db.js';
import { yearRecap, yearStoryWindow } from '../core/year.mjs';
import { yearRows, rankText, shareRecap } from './recap.js';
import { formatNum } from './format.js';

const KEY = 'yearseen';
let seenYear = null; // the year whose story already opened by itself; null until it has been read (then the bell shows no dot)
let loaded = false;
const reduced = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The year to show today, or null: inside the one-week window and with at least one workout that year. */
export function storyYear(today = todayKey()) {
  const y = yearStoryWindow(today);
  return y != null && yearRecap(store.workouts, y).current.workouts > 0 ? y : null;
}
/** The bell has something new to open: the story is on show and has not opened yet. */
export const storyUnseen = () => loaded && storyYear() != null && seenYear !== storyYear();

async function markSeen(y) { seenYear = y; try { await dbPut('kv', y, KEY); } catch { /* the story is never worth an error */ } }

/** Count a number up to its value (about 0.9 s); no movement under reduced motion. */
function countUp(el, to, format) {
  el.textContent = format(to);
  if (reduced() || !(to > 0)) return;
  const t0 = performance.now(), dur = 900;
  const step = (now) => { const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3; el.textContent = format(Math.round(to * e)); if (k < 1 && el.isConnected) requestAnimationFrame(step); else el.textContent = format(to); };
  el.textContent = format(0);
  requestAnimationFrame(step);
}

export function openYearStory(y = storyYear()) {
  if (y == null) return null;
  const r = yearRecap(store.workouts, y, data().byId);
  const rank = rankText();
  const sub = rank ? `${y} · ${rank}` : String(y);
  const rows = yearRows(r);
  const big = h('span', { class: 'ys-big display num' });
  const bigKg = h('span', { class: 'ys-big display num' });
  const body = h('div', { class: 'year-story stack' },
    h('p', { class: 'ys-lead', text: t('year.story.lead') }),
    h('div', { class: 'ys-hero' },
      h('div', { class: 'ys-hero-col', 'data-stat': 'workouts' }, big, h('span', { class: 'row-sub', text: t('recap.workouts') })),
      h('div', { class: 'ys-hero-col', 'data-stat': 'volume' }, bigKg, h('span', { class: 'row-sub', text: t('unit.kg') + ' · ' + t('fin.volume') }))),
    h('div', { class: 'recap-year', role: 'img', 'aria-label': `${t('recap.days')}: ${r.current.days}` },
      r.months.map((on, i) => h('span', { class: `recap-month${on ? ' on' : ''}` }, h('b', { text: formatNum(i + 1, 0), 'aria-hidden': 'true' })))),
    h('div', { class: 'stats-grid recap-grid' }, rows.filter((x) => x[3] !== 'workouts' && x[3] !== 'volume').map(([lab, val, , key]) => // the two big numbers above are not repeated
      h('div', { class: 'stat', 'data-stat': key }, h('span', { class: 'stat-v display num', text: val }), h('span', { class: 'recap-sub' }, h('span', { class: 'stat-l', text: lab }))))),
    button({ label: t('year.share'), icon: 'share', block: true, onClick: () => shareRecap({ title: t('year.share.title', { y }), sub, dots: r.months.map((on, i) => ({ text: String(i + 1), on })), rows }, 'year') }));
  const sh = openSheet({ title: t('year.story.title', { y }), content: body, tall: true });
  countUp(big, r.current.workouts, (n) => formatNum(n, 0));
  countUp(bigKg, r.current.volume, (n) => formatNum(n, 0));
  return sh;
}

/** Called once the app is up: reads whether the story already opened, and opens it by itself the first time during its week. */
export async function scheduleYearStory({ today } = {}) {
  try { const v = await dbGet('kv', KEY); seenYear = Number.isInteger(v) ? v : null; } catch { seenYear = null; }
  loaded = true;
  const y = storyYear(today);
  if (y == null || seenYear === y) return;
  setTimeout(() => {
    // never over another sheet, a rank-up, the first-run screens or a workout in progress
    if (store.draft || document.querySelector('.sheet, .overlay, .rankup, .onboarding') || document.hidden) return;
    markSeen(y);
    openYearStory(y);
  }, 2500);
}

/** The card behind the bell: open it again any time during the week. */
export function yearCard(close, today, { preview = false } = {}) {
  const y = storyYear(today);
  if (y == null) return null;
  return h('section', { class: 'card card-accent year-card' },
    h('b', { text: t('year.card.title', { y }) }),
    h('span', { class: 'row-sub', text: t('year.card.body') }),
    button({ label: t('year.card.open'), icon: 'progress', block: true, onClick: () => { close(); if (!preview) markSeen(y); openYearStory(y); } }));
}

/** A look at this year's summary on any day, only off the real app (the demo, tests). Link: #/year-preview. It shows the bell card and the pop-up as they look in their week. */
export function yearPreviewScreen() {
  const y = Number(todayKey().slice(0, 4));
  return h('main', { class: 'screen' },
    h('header', { class: 'screen-head' }, h('h1', { text: t('year.story.title', { y }) })),
    h('div', { class: 'stack' },
      yearCard(() => {}, `${y}-12-31`, { preview: true }) ?? button({ label: t('year.card.open'), icon: 'progress', block: true, onClick: () => openYearStory(y) }))); // the card behind the bell; without a workout this year, just the button
}
