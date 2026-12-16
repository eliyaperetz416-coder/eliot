// Progress tab (redesign): three tabs. Rank = the pyramid + your exercises; Body = muscle map + groups; Numbers = tiles + chart.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { TIER_COLORS, RANK_GROUPS, muscleRatings, tierFor } from '../core/ranks.mjs';
import { ratingsOf } from '../core/post.mjs';
import { MAP_COLORS, GROUP_OF_MUSCLE, expandIds } from '../core/muscles.mjs';
import { freshnessByMuscle, freshColor } from '../core/recovery.mjs';
import { weeklySetsByMuscle, rangeKeys, setsColor, setsLevel, formatSets, SETS_LOW, SETS_HIGH, SETS_COLORS } from '../core/weekly-sets.mjs';
import { exerciseRankTable, muscleBestExercises, polygonRating, polygonBestExercises } from '../core/views.mjs';
import { list, listRow, segmented, openSheet } from './components.js';
import { data } from './data.js';
import { store, shownOverall, todayKey } from './store.js';
import { pyramid, pyramidNote } from './pyramid.js';
import { weeklyCount, weeklyVolume, prsSince } from '../core/charts.mjs';
import { barChart, chartCard } from './charts.js';
import { BONUS } from '../core/consistency.mjs';
import { rankBonus, PARTS } from '../core/bonus.mjs';
import { muscleMap } from './muscle-map.js';
import { emblem } from './emblem.js';
import { openNeedSheet } from './need.js';
import { formatDateTime, formatKg, formatNum } from './format.js';

const nameOf = (ex) => (getLanguage() === 'he' ? ex.nameHe : ex.nameEn);
const tierText = (tr) => (tr.division ? `${t(`tier.${tr.tier}`)} ${tr.division}` : t(`tier.${tr.tier}`));
const view = { tab: 'rank', mode: 'rank', sort: 'rating', all: false, range: 'last7' };

function setText(ex, b) {
  if (ex.type === 'time' || ex.type === 'cardio') return `${Math.floor(b.reps / 60)}:${String(Math.round(b.reps % 60)).padStart(2, '0')} ${t('need.minutes')}`;
  const w = Number(b.weight) > 0 ? `${formatKg(b.weight)}` : '';
  const sets = ex.type === 'bodyweight' ? `${w ? '+' + w : ''}${w ? '×' : ''}${b.reps}` : `${w}×${b.reps}`;
  return `${sets} · ${t('ranks.oneRM')} ${formatKg(b.oneRM)}`;
}

/** This week at a glance + workouts per week (OUR DESIGN). */
function summary() {
  const now = Date.now();
  const tile = (label, value) => h('div', { class: 'stat' }, h('span', { class: 'stat-v display num', text: value }), h('span', { class: 'stat-l', text: label }));
  const firstDay = getLanguage() === 'he' ? 0 : 1; // same week as the row on Today
  const counts = weeklyCount(store.workouts, now, 8, firstDay);
  const vol = weeklyVolume(store.workouts, now, 1, firstDay)[0].v;
  return [
    h('div', { class: 'stats-grid progress-tiles' },
      tile(t('prog.week.workouts'), String(counts[counts.length - 1].v)),
      tile(t('prog.week.volume'), `${formatNum(vol, 0)} ${t('unit.kg')}`),
      tile(t('prog.prs30'), String(prsSince(store.workouts, now - 30 * 86400000))),
      tile(t('prog.total'), String(store.workouts.length))),
    chartCard({ title: t('prog.perWeek'), subtitle: t('prog.perWeek.sub'), chart: barChart({ series: counts, title: t('prog.perWeek'), integer: true }), empty: store.workouts.length ? null : t('progress.nodata') }),
  ];
}

/** How the consistency bonus is made up (OUR DESIGN). Shown on the rank path screen. */
export function bonusCard() {
  const b = rankBonus({ workouts: store.workouts, byId: data().byId, ratings: ratingsOf(store.bests) });
  const p = b.parts;
  const row = (key, args, pts, max) => h('div', { class: 'bonus-row' }, h('span', { class: 'row-sub', text: t(key, args) }), h('b', { class: 'num', dir: 'ltr', text: `+${pts}/${max}` }));
  return h('section', { class: 'card bonus-card' },
    h('div', { class: 'bonus-head' }, h('span', { class: 'row-title', text: t('bonus.title') }), h('b', { class: 'num bonus-total', dir: 'ltr', text: `+${b.total} / ${b.max}` })),
    row('bonus.days', { n: p.consistency.days }, p.consistency.dayPoints, BONUS.DAY_POINTS_CAP),
    row('bonus.streak', { n: p.consistency.streakWeeks }, p.consistency.streakPoints, BONUS.STREAK_POINTS_CAP),
    row('bonus.volume', { pct: p.volume.pct > 0 ? `+${p.volume.pct}` : String(p.volume.pct) }, p.volume.points, PARTS.VOLUME_MAX),
    row('bonus.cover', { n: p.balance.cover }, p.balance.coverPoints, PARTS.COVER_MAX),
    row('bonus.balance', {}, p.balance.balancePoints, PARTS.BALANCE_MAX),
    row('bonus.quests', { n: p.quests.claimed }, p.quests.points, PARTS.QUEST_MAX),
    row('bonus.wods', { n: p.wods.done, prs: p.wods.prs }, p.wods.points, PARTS.WOD_MAX),
    row('bonus.goal', { weeks: p.goal.weeks, goal: p.goal.goal }, p.goal.points, PARTS.GOAL_MAX),
    row('bonus.activity', { days: p.activity.days, prs: p.activity.prs }, p.activity.points, PARTS.ACTIVITY_MAX),
    h('p', { class: 'row-sub bonus-note', text: t('bonus.note') }));
}

const SORTS = ['rating', 'name', 'oneRM', 'recent'];

export function ranksScreen() {
  const d = data();
  const root = h('main', { class: 'screen' });

  function sortSheet() {
    const sh = openSheet({ title: t('ranks.sort'), content: h('div', { class: 'list' }, SORTS.map((k) => h('button', { class: 'row', type: 'button', 'aria-pressed': String(view.sort === k), onclick: () => { view.sort = k; sh.close(); draw(); } },
      h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: t(`ranks.sort.${k}`) })), view.sort === k ? icon('check', 'row-end') : null))) });
  }

  /** Rank tab: the pyramid, then your exercises (five, then "+N more" in place). */
  function rankTab() {
    const o = shownOverall();
    const table = exerciseRankTable(store.bests, d.byId, view.sort, nameOf);
    const rows = view.all ? table : table.slice(0, 5);
    return [
      pyramid({ rating: o.pending ? 0 : o.rating }),
      h('p', { class: 'row-sub center pyr-note', text: pyramidNote(o) }),
      h('div', { class: 'prog-sec-head' }, h('h2', { text: t('ranks.exercises') }),
        table.length ? h('button', { class: 'icon-btn prog-sort', type: 'button', 'aria-label': t('ranks.sort'), onclick: sortSheet }, icon('filter')) : null),
      table.length
        ? h('div', { class: 'ex-rank-list' }, rows.map((r) => {
          const tr = tierFor(r.rating);
          return h('button', { class: 'ex-rank-row', type: 'button', onclick: () => openNeedSheet(r.ex), 'aria-label': `${nameOf(r.ex)}: ${tierText(tr)}, ${formatNum(r.rating, 0)}` },
            h('span', { class: 'tier-dot', style: `background:${tr.tier === 'greekgod' ? '#7df9ff' : TIER_COLORS[tr.tier]}`, 'aria-hidden': 'true' }),
            h('span', { class: 'row-title', text: nameOf(r.ex) }), h('span', { class: 'display num ex-rank-n', text: formatNum(r.rating, 0) }));
        }))
        : h('p', { class: 'row-sub', text: t('ranks.exercises.empty') }),
      table.length > rows.length ? h('button', { class: 'more-rows', type: 'button', onclick: () => { view.all = true; draw(); } }, t('ranks.more.rows', { n: table.length - rows.length })) : null,
    ];
  }

  /** Body tab: the muscle map (rank / recovery) and the eleven groups. */
  function bodyTab() {
    const ratings = ratingsOf(store.bests);
    const groups = muscleRatings(ratings, d.byId);
    const panel = h('div', { class: 'mmap-panel' });
    const muscleName = (id) => t(`muscle.${id.replace(/^(left|right)-soleus$/, 'calves')}`);
    let paint, onSelect;
    const trainable = (id) => d.exercises.some((e) => e.ranked !== false && expandIds(e.primaryMuscles ?? []).includes(id)); // has its own exercises
    if (view.mode === 'rank') {
      paint = (id) => {
        const g = GROUP_OF_MUSCLE[id];
        const own = g ? 0 : polygonRating(id, store.bests, d.byId); // outside the groups (inner thigh, forearm): its own exercises
        const r = g ? groups[g] : own;
        if (!r) return { fill: MAP_COLORS.dim, label: `${muscleName(id)} · ${g || trainable(id) ? t('rank.unranked') : t('ranks.notRanked')}` };
        const tr = tierFor(r);
        return { fill: TIER_COLORS[tr.tier], glow: true, label: `${muscleName(id)} · ${tierText(tr)} · ${formatNum(r, 0)}` };
      };
      onSelect = (id) => {
        const g = GROUP_OF_MUSCLE[id];
        if (!g && !trainable(id)) { panel.replaceChildren(h('p', { class: 'row-sub', text: t('ranks.notRankedHint') })); return; }
        const best = g ? muscleBestExercises(g, store.bests, d.byId, 3) : polygonBestExercises(id, store.bests, d.byId, 3);
        panel.replaceChildren(h('div', { class: 'section-label', text: `${g ? t(`group.${g}`) : muscleName(id)} · ${t('ranks.bestExercises')}` }),
          best.length ? h('div', { class: 'list' }, best.map((b) => h('button', { class: 'row', type: 'button', onclick: () => openNeedSheet(b.ex) },
            h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: nameOf(b.ex) }), h('span', { class: 'row-sub num' }, h('bdi', { text: setText(b.ex, b) }))),
            h('span', { class: 'row-end num', text: formatNum(b.rating, 0) }))))
            : h('p', { class: 'row-sub', text: t('ranks.noneInGroup') }));
      };
    } else if (view.mode === 'sets') {
      const ids = [...d.muscles.anterior, ...d.muscles.posterior].map((m) => m.id);
      const wodById = Object.fromEntries((d.wods?.wods ?? []).map((w) => [w.id, w]));
      const sets = weeklySetsByMuscle(store.workouts, d.byId, rangeKeys(todayKey(), view.range, getLanguage() === 'he' ? 0 : 1), ids, wodById);
      paint = (id) => ({ fill: setsColor(sets[id] ?? 0), label: `${muscleName(id)} · ${t('sets.count', { n: formatSets(sets[id] ?? 0) })}` });
      onSelect = (id) => {
        const n = sets[id] ?? 0;
        panel.replaceChildren(h('p', { class: 'row-sub center', text: n > 0 ? `${t('sets.count', { n: formatSets(n) })} · ${t(`sets.level.${setsLevel(n)}`)}` : t('sets.none') }));
      };
    } else {
      const ids = [...d.muscles.anterior, ...d.muscles.posterior].map((m) => m.id);
      const wodById = Object.fromEntries((d.wods?.wods ?? []).map((w) => [w.id, w])); // WOD results store no sets (Elia 27.11)
      const fresh = freshnessByMuscle(store.workouts, d.byId, Date.now(), ids, wodById);
      paint = (id) => {
        const f = fresh[id]; const pct = Math.round((f?.freshness ?? 1) * 100);
        return { fill: freshColor(f?.freshness ?? 1), label: f?.trainedAt == null ? `${muscleName(id)} · ${t('recovery.fresh')}` : `${muscleName(id)} · ${t('recovery.pct', { n: pct })}${f.hoursLeft >= 1 ? ` · ${t('recovery.hoursLeft', { n: Math.round(f.hoursLeft) })}` : ''}` };
      };
      onSelect = (id) => {
        const f = fresh[id];
        panel.replaceChildren(h('p', { class: 'row-sub center', text: f?.trainedAt == null ? t('recovery.never') : t('recovery.last', { date: formatDateTime(f.trainedAt) }) }));
      };
    }
    const swatch = (c, text) => h('span', { class: 'sets-key' }, h('i', { style: `background:${c}`, 'aria-hidden': 'true' }), text);
    const setsLegend = h('div', { class: 'sets-legend' },
      segmented({ label: t('sets.range'), value: view.range, onChange: (v) => { view.range = v; draw(); }, options: [{ value: 'last7', label: t('sets.range.last7') }, { value: 'week', label: t('sets.range.week') }] }),
      h('div', { class: 'sets-keys' }, swatch(SETS_COLORS.low, t('sets.key.low', { n: SETS_LOW })), swatch(SETS_COLORS.mid, t('sets.key.mid', { a: SETS_LOW, b: SETS_HIGH - 1 })), swatch(SETS_COLORS.high, t('sets.key.high', { n: SETS_HIGH }))),
      h('p', { class: 'row-sub center', text: t('sets.disclaimer') }));
    const legend = view.mode === 'sets' ? setsLegend : view.mode === 'recovery'
      ? h('div', { class: 'recov-legend' }, h('span', { class: 'recov-bar' }), h('div', { class: 'recov-ends' }, h('span', { text: t('recovery.tired') }), h('span', { text: t('recovery.fresh') })), h('p', { class: 'row-sub center', text: t('recovery.disclaimer') }))
      : null;
    return [h('div', { class: 'prog-body' },
      segmented({ label: t('ranks.map'), value: view.mode, onChange: (m) => { view.mode = m; draw(); }, options: [{ value: 'rank', label: t('ranks.mode.rank') }, { value: 'recovery', label: t('ranks.mode.recovery') }, { value: 'sets', label: t('ranks.mode.sets') }] }),
      h('div', { style: 'padding-block-start:12px' }, muscleMap({ muscles: d.muscles, mode: view.mode, paint, onSelect })),
      legend, panel,
      h('div', { class: 'section-label', text: t('ranks.muscles') }),
      h('div', { class: 'list' }, RANK_GROUPS.map((g) => {
        const r = groups[g]; const tr = r ? tierFor(r) : null;
        return h('div', { class: 'row group-row' },
          emblem({ tier: tr ? tr.tier : 'unranked', divisionIndex: tr?.divisionIndex ?? 0, size: 40, label: t(`group.${g}`) }),
          h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: t(`group.${g}`) }), h('span', { class: 'row-sub', text: tr ? tierText(tr) : t('rank.unranked') })),
          h('span', { class: 'row-end num', text: r ? formatNum(r, 0) : '–' }));
      })))];
  }

  /** Numbers tab: this week's tiles, workouts per week, and the detailed charts. */
  function dataTab() {
    return [...summary(),
      h('div', { style: 'padding-block-start:12px' }, list([
        listRow({ title: t('progress.title'), sub: t('progress.sub'), icon: 'history', onClick: () => { location.hash = '#/progress'; } }),
      ]))];
  }

  function draw() {
    const tabs = { rank: rankTab, body: bodyTab, data: dataTab };
    if (!tabs[view.tab]) view.tab = 'rank';
    root.replaceChildren(...[
      h('header', { class: 'screen-head' }, h('h1', { text: t('tab.ranks') }),
        h('a', { class: 'icon-btn prog-share', href: '#/card', 'aria-label': t('card.title') }, icon('share'))),
      h('div', { class: 'prog-tabs' }, segmented({ label: t('tab.ranks'), value: view.tab, onChange: (v) => { view.tab = v; draw(); },
        options: [{ value: 'rank', label: t('prog.tab.rank') }, { value: 'body', label: t('prog.tab.body') }, { value: 'data', label: t('prog.tab.data') }] })),
      ...tabs[view.tab](),
    ].flat().filter(Boolean));
  }
  draw();
  return root;
}
