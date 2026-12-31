// The year in numbers, jumping in by itself for one week at the end of the year (OUR DESIGN, Elia 21.12, like Spotify's yearly recap):
// from 31 December to 6 January it opens once on its own, a card behind the bell lets you open it again, and after that week it is gone
// until next year. Nothing to dig for, nothing to turn on. It only reads saved workouts, so it never changes ranks, points or drachmas.
import { h } from './dom.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { button } from './components.js';
import { icon } from './icons.js';
import { emblem } from './emblem.js';
import { tierFor } from '../core/ranks.mjs';
import { compareVolume } from '../core/compare.mjs';
import { data } from './data.js';
import { store, todayKey, shownOverall } from './store.js';
import { dbGet, dbPut } from './db.js';
import { yearRecap, yearStats, daysOfYear, yearStoryWindow } from '../core/year.mjs';
import { yearRows, rankText, shareRecap } from './recap.js';
import { formatNum, fmtTime } from './format.js';

const KEY = 'yearstory'; // a new key: whoever saw the first, plain summary gets the story by itself once too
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

const nameOf = (ex) => (getLanguage() === 'he' ? ex.nameHe : ex.nameEn);
const SLIDE_MS = 6000;
// one light colour per slide (red green blue), so each number has its own room
const HUES = { hello: '255 196 61', workouts: '255 122 61', days: '255 196 61', time: '96 165 255', volume: '180 120 255', months: '64 214 160', when: '92 200 255', muscles: '255 92 122', fav: '255 160 60', heavy: '255 70 90', gain: '70 224 140', prs: '255 214 92', end: '255 196 61' };
const d = (ms) => `animation-delay:${ms}ms`;
const line = (cls, text, delay, attrs = {}) => h('p', { class: `ys-in ${cls}`, style: d(delay), text, ...attrs });

/** A big number that counts up from zero when its slide arrives. */
function huge(value, format, key, delay = 150) {
  const el = h('span', { class: 'ys-huge display num ys-in', style: d(delay), 'data-stat': key, dir: 'ltr' });
  countUp(el, value, format);
  return el;
}

/** The slides, each a small scene. One with nothing to say is left out. */
function slidesOf(y, r, x, ctl) {
  const byId = data().byId, int = (n) => formatNum(n, 0), c = r.current, out = [];
  const add = (key, build) => out.push({ key, build });
  const exLine = (id) => (byId[id] ? nameOf(byId[id]) : '');
  const thumb = (id) => (byId[id]?.image ? h('img', { class: 'ys-photo ys-in', style: d(350), src: byId[id].image, alt: '', decoding: 'async' }) : null);

  add('hello', () => [
    line('ys-kicker', t('year.s.hello'), 100),
    h('p', { class: 'ys-year display', text: String(y), dir: 'ltr' }),
    store.profile?.name ? line('ys-name', store.profile.name, 900) : null,
    line('ys-hint', t('year.s.tap'), 1500),
  ]);
  add('workouts', () => [huge(c.workouts, int, 'workouts'), line('ys-label', t('recap.workouts'), 500), line('ys-sub', t('year.s.days', { n: int(c.days) }), 900)]);
  add('days', () => [
    line('ys-sub', t('year.s.calendar'), 100),
    h('div', { class: 'ys-wall', role: 'img', 'aria-label': t('year.s.days', { n: int(c.days) }) },
      daysOfYear(y).map((k, i) => h('i', { class: x.trained.has(k) ? 'on' : null, style: x.trained.has(k) ? d(200 + i * 6) : null }))),
    huge(c.days, int, 'days', 500), line('ys-sub', t('recap.days'), 800),
  ]);
  if (c.minutes >= 60) add('time', () => [
    huge(Math.round(c.minutes / 60), int, 'hours'), line('ys-label', t('year.s.hours'), 500),
    x.avgMinutes ? line('ys-sub', t('year.s.avg', { n: int(x.avgMinutes) }), 900) : null,
    x.longestMinutes ? line('ys-sub', t('year.s.longest', { n: int(x.longestMinutes) }), 1200) : null,
  ]);
  if (c.volume > 0) add('volume', () => {
    const cmp = compareVolume(c.volume);
    return [
      huge(c.volume, int, 'volume'), line('ys-label', t('year.s.volume'), 500),
      cmp ? h('div', { class: 'ys-crowd', 'aria-hidden': 'true' }, Array.from({ length: Math.max(1, Math.min(12, Math.floor(cmp.ratio))) }, (_, i) => h('span', { class: 'ys-pop', style: d(900 + i * 110), text: cmp.item.icon }))) : null,
      cmp ? line('ys-sub', cmp.ratio >= 1.5 ? t('year.s.like', { n: int(Math.floor(cmp.ratio)), name: t(`cmp.${cmp.item.id}`) }) : t('year.s.like.one', { name: t(`cmp.${cmp.item.id}`) }), 1300) : null,
      line('ys-small', t('year.s.sets', { sets: int(c.sets), reps: int(x.reps) }), 1700),
    ];
  });
  if (x.bestMonth != null && c.workouts > 1) add('months', () => {
    const top = Math.max(...x.perMonth, 1), month = (i) => fmtTime({ month: 'long', timeZone: 'UTC' }, Date.UTC(y, i, 15));
    return [
      line('ys-kicker', t('year.s.month'), 100),
      line('ys-title display', month(x.bestMonth), 500),
      h('div', { class: 'ys-bars', role: 'img', 'aria-label': x.perMonth.map((n, i) => `${month(i)}: ${n}`).join(', ') },
        x.perMonth.map((n, i) => h('span', { class: `ys-bar${i === x.bestMonth ? ' best' : ''}` }, h('i', { style: `height:${Math.round((n / top) * 100)}%;${d(300 + i * 90)}` }), h('b', { text: int(i + 1) })))),
      line('ys-sub', t('year.s.month.n', { n: int(x.perMonth[x.bestMonth]) }), 1500),
    ];
  });
  if (x.weekday != null && c.workouts > 2) add('when', () => [
    line('ys-kicker', t('year.s.when'), 100),
    line('ys-title display', fmtTime({ weekday: 'long', timeZone: 'UTC' }, Date.UTC(2026, 2, 1 + x.weekday, 12)), 500), // 1 March 2026 was a Sunday
    x.band ? line('ys-sub', t(`year.s.band.${x.band}`), 1000) : null,
    x.streakWeeks > 1 ? line('ys-label', t('year.s.streak', { n: int(x.streakWeeks) }), 1600) : null,
  ]);
  if (x.muscles.length) add('muscles', () => [
    line('ys-kicker', t('year.s.muscles'), 100),
    h('div', { class: 'ys-rows' }, x.muscles.map((m, i) => h('div', { class: 'ys-row ys-in', style: d(400 + i * 350) },
      h('span', { class: 'ys-row-name', text: t(`group.${m.group}`) }), h('span', { class: 'ys-row-n', text: t('year.s.nsets', { n: int(m.sets) }) }),
      h('i', { class: 'ys-meter', style: `width:${Math.max(8, Math.round((m.sets / x.muscles[0].sets) * 100))}%;${d(500 + i * 350)}` })))),
  ]);
  if (x.tops.length && byId[x.tops[0].id]) add('fav', () => [
    line('ys-kicker', t('year.s.fav'), 100), thumb(x.tops[0].id),
    line('ys-title display', exLine(x.tops[0].id), 700), line('ys-sub', t('year.s.nsets', { n: int(x.tops[0].sets) }), 1100),
    ...x.tops.slice(1).filter((o) => byId[o.id]).map((o, i) => line('ys-small', `${i + 2}. ${exLine(o.id)} · ${t('year.s.nsets', { n: int(o.sets) })}`, 1500 + i * 250)),
  ]);
  if (r.heaviest && byId[r.heaviest.id]) add('heavy', () => [
    line('ys-kicker', t('year.heaviest.none'), 100),
    huge(r.heaviest.weight, (n) => formatNum(n, 1), 'heaviest', 500), line('ys-label', t('unit.kg'), 800),
    line('ys-title display', exLine(r.heaviest.id), 1100), line('ys-sub', r.heaviest.reps === 1 ? t('year.s.rep1') : t('year.s.reps', { n: int(r.heaviest.reps) }), 1400),
  ]);
  if (x.gain && byId[x.gain.id]) add('gain', () => [
    line('ys-kicker', t('year.s.gain'), 100),
    huge(Math.round(x.gain.pct * 100), (n) => `+${int(n)}%`, 'gain', 500),
    line('ys-title display', exLine(x.gain.id), 1100), line('ys-sub', t('year.s.gain.sub', { from: formatNum(x.gain.from, 0), to: formatNum(x.gain.to, 0) }), 1500),
  ]);
  if (c.prs > 0) add('prs', () => [
    h('div', { class: 'ys-medal ys-pop', style: d(100), 'aria-hidden': 'true', text: '🏆' }),
    huge(c.prs, int, 'prs', 500), line('ys-label', t('year.s.prs'), 900),
  ]);
  add('end', () => {
    const o = shownOverall(), tr = o && !o.pending ? tierFor(o.rating) : null, rank = rankText();
    const rows = yearRows(r);
    return [
      tr ? h('div', { class: 'ys-emblem ys-in', style: d(100) }, emblem({ tier: tr.tier, divisionIndex: tr.divisionIndex ?? 0, size: 104, label: rank })) : null,
      line('ys-title display', t('year.s.end', { y }), 400),
      h('div', { class: 'stats-grid recap-grid ys-grid' }, rows.map(([lab, val, , key], i) =>
        h('div', { class: 'stat ys-in', style: d(700 + i * 120), 'data-stat': key }, h('span', { class: 'stat-v display num', text: val }), h('span', { class: 'recap-sub' }, h('span', { class: 'stat-l', text: lab }))))),
      h('div', { class: 'ys-actions ys-in', style: d(1500) },
        h('button', { class: 'btn btn-primary btn-block ys-share', type: 'button', onclick: () => shareRecap({ title: t('year.share.title', { y }), sub: rank ? `${y} · ${rank}` : String(y), dots: r.months.map((on, i) => ({ text: String(i + 1), on })), rows }, 'year') }, icon('share'), t('year.share')),
        h('button', { class: 'btn btn-secondary btn-block ys-again', type: 'button', onclick: () => ctl.go(0) }, t('year.s.again'))),
      line('ys-small', t('year.s.next', { next: y + 1 }), 1800),
    ];
  });
  return out;
}

/** The story itself: full screen, one scene at a time. Tap to go on, tap the near edge to go back, hold to pause (OUR DESIGN, Elia 31.12). */
export function openYearStory(y = storyYear()) {
  if (y == null) return null;
  const r = yearRecap(store.workouts, y, data().byId), x = yearStats(store.workouts, y, data().byId);
  const still = reduced();
  let at = 0, closed = false, held = false, holdTimer = null;
  const behind = ['app', 'nav-root', 'rest-root'].map((id) => document.getElementById(id)).filter(Boolean);
  const wasInert = behind.map((el) => el.inert);
  const prevFocus = document.activeElement;
  const ctl = { go: (i) => show(i) };
  const slides = slidesOf(y, r, x, ctl);
  const bars = h('div', { class: 'ys-progress', 'aria-hidden': 'true' }, slides.map(() => h('span', {}, h('i'))));
  const scene = h('div', { class: 'ys-scene', 'aria-live': 'polite' });
  const closeBtn = h('button', { class: 'icon-btn ys-close', type: 'button', 'aria-label': t('common.close'), onclick: () => close() }, icon('close'));
  const sparks = h('div', { class: 'ys-sparks', 'aria-hidden': 'true' }, Array.from({ length: 22 }, (_, i) =>
    h('i', { style: `left:${(i * 47) % 100}%;width:${2 + (i % 3)}px;height:${2 + (i % 3)}px;animation-duration:${7 + (i % 5) * 1.6}s;animation-delay:-${(i * 1.3) % 9}s` })));
  const stage = h('div', { class: `year-story${still ? ' still' : ''}`, role: 'dialog', 'aria-modal': 'true', tabindex: '-1', 'aria-label': t('year.story.title', { y }) },
    sparks, bars,
    h('div', { class: 'ys-top' }, h('span', { class: 'ys-brand display', text: 'DEMIGOD', dir: 'ltr' }), closeBtn),
    scene,
    h('button', { class: 'ys-sr', type: 'button', onclick: () => show(at - 1) }, t('year.s.prevBtn')),
    h('button', { class: 'ys-sr', type: 'button', onclick: () => show(at + 1) }, t('year.s.nextBtn')));

  function show(i) {
    if (closed) return;
    at = Math.max(0, Math.min(slides.length - 1, i));
    const sl = slides[at];
    stage.style.setProperty('--c', HUES[sl.key]);
    stage.dataset.slide = sl.key;
    scene.replaceChildren(...sl.build().filter(Boolean)); // new nodes every time, so every entrance plays again
    scene.scrollTop = 0;
    [...bars.children].forEach((seg, k) => {
      const fill = h('i'); // a fresh bar restarts its animation
      const full = k < at || (k === at && (still || at === slides.length - 1)); // nothing to wait for on the last scene
      seg.className = full ? 'done' : k === at ? 'now' : '';
      seg.replaceChildren(fill);
      if (k === at && !full) { fill.style.animationDuration = `${SLIDE_MS}ms`; fill.addEventListener('animationend', () => show(at + 1)); }
    });
  }
  const pause = (on) => stage.classList.toggle('paused', on);
  const onKey = (e) => {
    const rtl = document.documentElement.dir === 'rtl';
    if (e.key === 'Escape') close();
    else if (e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) show(at + 1);
    else if (e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) show(at - 1);
  };
  const onHide = () => pause(document.hidden);
  const onNav = () => close();
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(holdTimer);
    document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onHide); window.removeEventListener('hashchange', onNav);
    behind.forEach((el, k) => { el.inert = wasInert[k]; });
    stage.remove();
    prevFocus?.focus?.();
  }
  const release = () => { clearTimeout(holdTimer); pause(false); };
  stage.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; held = false; holdTimer = setTimeout(() => { held = true; pause(true); }, 230); });
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  stage.addEventListener('click', (e) => {
    if (e.target.closest('button') || held) { held = false; return; }
    const part = e.clientX / Math.max(1, window.innerWidth);
    const back = document.documentElement.dir === 'rtl' ? part > 0.68 : part < 0.32; // "back" is on the side you read from
    show(at + (back ? -1 : 1));
  });
  document.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onHide); window.addEventListener('hashchange', onNav);
  for (const el of behind) el.inert = true;
  document.body.append(stage);
  show(0);
  stage.focus({ preventScroll: true }); // the stage itself: no focus ring on the X when it opens by itself
  return { close };
}

/** Called once the app is up: reads whether the story already opened, and opens it by itself the first time during its week. */
export async function scheduleYearStory({ today } = {}) {
  try { const v = await dbGet('kv', KEY); seenYear = Number.isInteger(v) ? v : null; } catch { seenYear = null; }
  loaded = true;
  const y = storyYear(today);
  if (y == null || seenYear === y) return;
  setTimeout(() => {
    // never over another sheet, a rank-up, the first-run screens or a workout in progress
    if (store.draft || document.querySelector('.sheet, .overlay, .rankup, .onboarding, .year-story') || document.hidden) return;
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
