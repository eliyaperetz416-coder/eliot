// Stretching after a workout (OUR DESIGN, Elia 15.12: optional, switched on in Settings). A card on the result screen with the
// stretches for the muscles you worked, and a guided sheet: one stretch at a time with a countdown, then the next one by itself.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { button, openSheet } from './components.js';
import { getSettings } from './storage.js';
import { data } from './data.js';
import { stretchPlan, planSeconds } from '../core/stretches.mjs';
import { formatClock } from '../core/timer.mjs';

const he = () => getLanguage() === 'he';
const nameOf = (s) => (he() ? s.nameHe : s.nameEn);
const stepOf = (s) => (he() ? s.stepHe : s.stepEn);
const minutes = (plan) => Math.max(1, Math.round(planSeconds(plan) / 60));

/** The guided sheet. Each stretch counts down from its time; "Next" and "Back" move by hand, the end of the time moves on. */
export function openStretchSheet(plan) {
  let i = 0, endMs = 0, timer = null;
  const body = h('div', { class: 'stretch-run stack' });
  const sh = openSheet({ title: t('stretch.title'), tall: true, content: body });
  const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
  function start(n) {
    i = n; endMs = Date.now() + (plan[i]?.sec ?? 0) * 1000; draw();
  }
  function draw() {
    stop();
    if (i >= plan.length) {
      body.replaceChildren(h('div', { class: 'stretch-done' }, h('span', { class: 'result-tick', 'aria-hidden': 'true' }, icon('check')), h('h3', { text: t('stretch.done') }), h('p', { class: 'row-sub', text: t('stretch.done.sub') })),
        button({ label: t('common.close'), block: true, onClick: () => sh.close() }));
      return;
    }
    const s = plan[i];
    const clock = h('div', { class: 'stretch-clock display num', dir: 'ltr', 'aria-live': 'off', text: formatClock(s.sec) });
    const tick = () => {
      if (!body.isConnected) { stop(); return; }
      const left = Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
      clock.textContent = formatClock(left);
      if (left <= 0) { stop(); start(i + 1); }
    };
    body.replaceChildren(
      h('div', { class: 'row-sub stretch-count', text: t('stretch.count', { i: i + 1, n: plan.length }) }),
      h('h3', { class: 'stretch-name', text: nameOf(s) }),
      h('p', { class: 'stretch-step', text: stepOf(s) }),
      s.each ? h('p', { class: 'row-sub', text: t('stretch.each', { n: s.sec / 2 }) }) : h('p', { class: 'row-sub', text: t('stretch.hold', { n: s.sec }) }),
      clock,
      h('div', { class: 'stretch-nav' },
        button({ label: t('stretch.back'), variant: 'secondary', disabled: i === 0, onClick: () => start(i - 1) }),
        button({ label: i === plan.length - 1 ? t('stretch.finish') : t('stretch.next'), onClick: () => start(i + 1) })));
    timer = setInterval(tick, 250);
  }
  start(0);
}

/** The card for the result screen, or null when stretching is off or nothing was worked. */
export function stretchCard(workout) {
  if (getSettings().stretchAfter !== true) return null;
  const plan = stretchPlan(workout, data().byId);
  if (!plan.length) return null;
  return h('section', { class: 'card stretch-card', 'data-stretch': String(plan.length) },
    h('div', { class: 'row-title', text: t('stretch.card.title') }),
    h('p', { class: 'row-sub', text: t('stretch.card.sub', { n: plan.length, m: minutes(plan) }) }),
    h('ul', { class: 'stretch-list' }, plan.map((s) => h('li', { text: nameOf(s) }))),
    button({ label: t('stretch.start'), icon: 'play', block: true, onClick: () => openStretchSheet(plan) }));
}
