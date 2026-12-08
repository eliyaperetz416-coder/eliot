// Small things that make the app feel solid, like Apple's own apps (OUR DESIGN, 07.12, Elia: "warm and smooth").
// Numbers that count to their new value, a light tap of the phone, the big title that folds into a bar as you scroll,
// and a swipe from the edge to go back. All of it stops under reduced motion (iOS setting or the app's own).
import { h } from './dom.js';

const reduced = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- numbers that count ---------- */
const lastShown = new Map(); // key -> the number last shown for it, so the next screen counts from there

/** Shows `to` in `el`; if this key showed another number before, it counts there smoothly (about half a second). */
export function countTo(key, el, to, format = String) {
  const from = lastShown.get(key);
  lastShown.set(key, to);
  el.textContent = format(to);
  if (from == null || from === to || reduced() || !Number.isFinite(from) || !Number.isFinite(to)) return el;
  el.textContent = format(from);
  const start = performance.now(), dur = 650;
  const step = (now) => {
    const k = Math.min(1, (now - start) / dur), e = 1 - (1 - k) ** 3;
    el.textContent = format(Math.round(from + (to - from) * e));
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
    else el.textContent = format(to);
  };
  requestAnimationFrame(step);
  el.classList.add('counting');
  setTimeout(() => el.classList.remove('counting'), dur + 50);
  return el;
}

/* ---------- a light tap of the phone ---------- */
// Android: the vibration API. iPhone (iOS 18+) has no such API, but toggling a native switch gives its own light tap;
// a hidden one is kept for that. Elsewhere it simply does nothing.
let tapSwitch = null;
export function haptic(kind = 'light') {
  try {
    if (navigator.vibrate) { navigator.vibrate(kind === 'success' ? [12, 60, 18] : 10); return; }
    if (!tapSwitch) {
      const input = h('input', { type: 'checkbox', switch: '', id: 'feel-tap', tabindex: '-1', 'aria-hidden': 'true' });
      tapSwitch = h('label', { for: 'feel-tap', class: 'feel-tap', 'aria-hidden': 'true' }, input);
      document.body.append(tapSwitch);
    }
    tapSwitch.click();
    if (kind === 'success') setTimeout(() => tapSwitch.click(), 110);
  } catch { /* no tap on this phone */ }
}

/* ---------- the big title folds into a bar ---------- */
let titleBar = null, titleObserver = null;
/** Called after every screen draw: watches the screen's big title; once it scrolls away, a small glass bar shows it. */
export function watchTitle(screenEl) {
  titleObserver?.disconnect(); titleObserver = null;
  if (!titleBar) { titleBar = h('div', { class: 'title-bar', 'aria-hidden': 'true' }, h('span')); document.body.append(titleBar); }
  titleBar.classList.remove('on');
  const h1 = screenEl?.querySelector?.('.screen-head h1, h1.display, h1');
  if (!h1 || !('IntersectionObserver' in window)) return;
  titleBar.firstChild.textContent = h1.textContent;
  titleObserver = new IntersectionObserver(([e]) => {
    titleBar.classList.toggle('on', !e.isIntersecting && e.boundingClientRect.top < 0);
  }, { rootMargin: '-8px 0px 0px 0px' });
  titleObserver.observe(h1);
}

/* ---------- swipe from the edge to go back ---------- */
/** Like iPhone apps: put a finger on the edge you read from and pull the screen across. Past a third of the width it goes
 *  back (the screen's own back link); less, and it springs back. Only on screens that have a back link and nothing open. */
export function edgeSwipeBack() {
  let start = null;
  const app = document.getElementById('app');
  const rtl = () => document.documentElement.dir === 'rtl';
  addEventListener('touchstart', (e) => {
    start = null;
    if (e.touches.length !== 1 || document.querySelector('.sheet, .rankup, .modal, dialog[open]')) return;
    const x = e.touches[0].clientX, edge = 24;
    const fromEdge = rtl() ? x > innerWidth - edge : x < edge;
    const back = app.querySelector('.back-link');
    if (fromEdge && back) start = { x, y: e.touches[0].clientY, back, dx: 0, moving: false };
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (!start) return;
    const t = e.touches[0];
    const dx = (t.clientX - start.x) * (rtl() ? -1 : 1), dy = t.clientY - start.y;
    if (!start.moving) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { start = null; return; } // a scroll, not a swipe
      if (dx < 8) return;
      start.moving = true;
    }
    start.dx = Math.max(0, dx);
    const main = app.firstElementChild;
    if (main) { main.style.transition = 'none'; main.style.transform = `translateX(${(rtl() ? -1 : 1) * start.dx}px)`; main.style.opacity = String(1 - Math.min(.5, start.dx / innerWidth)); }
  }, { passive: true });
  const end = () => {
    if (!start) return;
    const s = start; start = null;
    const main = app.firstElementChild;
    if (!s.moving || !main) return;
    if (s.dx > innerWidth / 3) { haptic(); document.documentElement.dataset.noVt = '1'; s.back.click(); return; } // the new screen replaces this one
    main.style.transition = 'transform 260ms var(--spring), opacity 260ms ease-out';
    main.style.transform = ''; main.style.opacity = '';
    setTimeout(() => { main.style.transition = ''; }, 300);
  };
  addEventListener('touchend', end, { passive: true });
  addEventListener('touchcancel', end, { passive: true });
}
