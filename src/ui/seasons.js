// Seasons (OUR DESIGN, Elia 15.12): this season's progress to a medal, and the medals of the seasons before. Reads saved workouts only.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t } from '../core/i18n.mjs';
import { list } from './components.js';
import { store, todayKey } from './store.js';
import { seasonList, MEDALS } from '../core/seasons.mjs';
import { TIER_COLORS } from '../core/ranks.mjs';

const nameOf = (s) => t(`seasons.q${s.q}`, { year: s.year });
const medalName = (id) => (id === 'none' ? t('seasons.none') : t(`seasons.medal.${id}`));
const colour = (id) => (id === 'none' ? '#5a5f78' : TIER_COLORS[id]);

/** A round medal: a ring in the medal colour with the days in the middle. */
export function medalBadge(days, medal, size = 56) {
  const c = colour(medal);
  return h('span', { class: `season-medal ${medal}`, style: `--m:${c};--sz:${size}px`, 'aria-hidden': 'true' }, h('b', { class: 'display num', text: String(days) }));
}

export function seasonsScreen() {
  const all = seasonList(store.workouts, todayKey());
  const cur = all[0], past = all.slice(1);
  const top = cur.next ? MEDALS.find((m) => m.id === cur.next.id) : null;
  const goal = top ? top.days : MEDALS[MEDALS.length - 1].days;
  return h('main', { class: 'screen seasons' },
    h('a', { class: 'back-link', href: '#/profile' }, icon('chevron', 'chev back-chev'), t('tab.profile')),
    h('header', { class: 'screen-head' }, h('h1', { text: t('seasons.title') })),
    h('section', { class: 'card season-now', 'data-season': cur.id },
      h('div', { class: 'section-label', text: t('seasons.current') }),
      h('div', { class: 'season-now-head' },
        medalBadge(cur.days, cur.medal, 88),
        h('div', { class: 'season-now-text' },
          h('h2', { class: 'row-title', text: nameOf(cur) }),
          h('div', { class: 'row-sub', text: t('seasons.left', { n: cur.daysLeft + 1 }) }),
          h('div', { class: 'row-sub', text: `${t('seasons.days')}: ${cur.days}` }))),
      h('div', { class: 'season-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': goal, 'aria-valuenow': Math.min(cur.days, goal) },
        h('i', { style: `width:${Math.min(100, Math.round((cur.days / goal) * 100))}%` })),
      h('p', { class: 'row-sub', text: cur.next ? t('seasons.next', { n: cur.next.need, medal: t(`seasons.medal.${cur.next.id}`) }) : t('seasons.top') })),
    past.length ? h('div', { class: 'section-label', text: t('seasons.past') }) : null,
    past.length ? list(past.map((s) => h('div', { class: 'row season-row', 'data-season': s.id, role: 'group', 'aria-label': t('seasons.aria', { season: nameOf(s), days: s.days, medal: medalName(s.medal) }) },
      medalBadge(s.days, s.medal, 44),
      h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: nameOf(s) }), h('div', { class: 'row-sub', text: medalName(s.medal) }))))) : null,
    h('p', { class: 'row-sub seasons-hint', text: t('seasons.hint') }));
}
