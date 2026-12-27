import { h } from './dom.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { searchExercises } from '../core/search.mjs';
import { emptyState, exThumb, openSheet, segmented } from './components.js';
import { loadData, data } from './data.js';
import { muscleMap } from './muscle-map.js';
import { store, noteOf, todayKey } from './store.js';
import { openNoteSheet } from './exercise-note.js';
import { e1rmSeries } from '../core/charts.mjs';
import { yearBest } from '../core/year.mjs';
import { goalRow, announceGoals } from './goals.js';
import { tierFor } from '../core/ranks.mjs';
import { barsFor, barName } from '../core/bars.mjs';
import { barIcon } from './bar-icons.js';
import { barBests } from '../core/post.mjs';
import { openNeedSheet } from './need.js';
import { button } from './components.js';
import { openMissingSheet } from './missing.js';
import { openRenameSheet } from './rename.js';
import { weightHint, openWeightSheet } from './weight-info.js';
import { formatDate, formatKg, formatNum } from './format.js';

const GROUPS = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'abs', 'other'];
const EQUIPMENT = ['barbell', 'dumbbell', 'machine', 'cable', 'ez-bar', 'bodyweight', 'other'];
const state = { q: '', group: null, equipment: null, ranked: 'all', mine: false };

const nameOf = (ex) => (getLanguage() === 'he' ? ex.nameHe : ex.nameEn);
const otherName = (ex) => (getLanguage() === 'he' ? ex.nameEn : ex.nameHe);
const haystack = (ex) => {
  const f = data().families[ex.family];
  return [ex.nameEn, ex.nameHe, t(`equipment.${ex.equipment}`), t(`group.${ex.muscleGroup}`), f?.nameEn, f?.nameHe, ...(ex.aliases ?? [])];
};

function filtered() {
  let list = data().exercises;
  if (state.group) list = list.filter((e) => e.muscleGroup === state.group);
  if (state.equipment) list = list.filter((e) => e.equipment === state.equipment);
  if (state.ranked === 'ranked') list = list.filter((e) => e.ranked);
  if (state.ranked === 'unranked') list = list.filter((e) => !e.ranked);
  if (state.mine) list = list.filter((e) => e.custom);
  return searchExercises(list, state.q, haystack);
}

const activeFilters = () => (state.group ? 1 : 0) + (state.equipment ? 1 : 0) + (state.ranked !== 'all' ? 1 : 0) + (state.mine ? 1 : 0);

function row(ex) {
  return h('a', { class: 'ex-row', href: `#/exercise/${ex.id}` },
    exThumb(ex),
    h('span', { class: 'row-main' },
      h('span', { class: 'row-title', text: nameOf(ex) }),
      h('span', { class: 'row-sub', text: `${t(`group.${ex.muscleGroup}`)} · ${t(`equipment.${ex.equipment}`)}${ex.custom ? ` · ${t('custom.mine')}` : ''}` })),
    ex.ranked ? h('span', { class: 'ranked-dot', title: t('exercises.filter.ranked'), 'aria-label': t('exercises.filter.ranked') }, icon('ranks')) : null,
    icon('chevron', 'chev'));
}

export function exercisesScreen() {
  const root = h('main', { class: 'screen' }, h('header', { class: 'screen-head' }, icon('bolt', 'mark'), h('h1', { text: t('exercises.title') })));
  const listBox = h('div', { class: 'ex-list' });
  const count = h('p', { class: 'ex-count' });
  const active = h('div', { class: 'chips-row' });
  const filterBtn = h('button', { class: 'btn btn-secondary filter-btn', type: 'button', 'aria-label': t('exercises.filters') });
  const search = h('input', { type: 'search', class: 'search-input', inputmode: 'search', enterkeyhint: 'search', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: t('exercises.search'), 'aria-label': t('exercises.search'), value: state.q });

  function update() {
    const list = filtered();
    count.textContent = t('exercises.count', { n: list.length });
    listBox.replaceChildren(...(list.length
      ? list.map(row)
      : [emptyState({ icon: 'exercises', title: t('exercises.none.title'), body: t('exercises.none.body') })]));
    filterBtn.replaceChildren(icon('filter'), h('span', { text: activeFilters() ? `${t('exercises.filters')} (${activeFilters()})` : t('exercises.filters') }));
    const chips = [];
    if (state.group) chips.push(chip(t(`group.${state.group}`), () => { state.group = null; update(); }));
    if (state.equipment) chips.push(chip(t(`equipment.${state.equipment}`), () => { state.equipment = null; update(); }));
    if (state.mine) chips.push(chip(t('custom.mine'), () => { state.mine = false; update(); }));
    if (state.ranked !== 'all') chips.push(chip(t(`exercises.filter.${state.ranked}`), () => { state.ranked = 'all'; update(); }));
    active.replaceChildren(...chips);
  }
  const chip = (label, onRemove) => h('button', { class: 'chip chip-removable', type: 'button', onclick: onRemove, 'aria-label': `${label} ✕` }, label, icon('close'));

  let timer;
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { state.q = search.value; update(); }, 120); });
  filterBtn.addEventListener('click', () => {
    const body = h('div', { class: 'stack' });
    const sheet = { close: () => {} };
    const optChips = (items, key, labelOf) => h('div', { class: 'chips-wrap' }, items.map((v) =>
      h('button', { class: 'chip chip-select', type: 'button', 'aria-pressed': String(state[key] === v), onclick: (e) => {
        state[key] = state[key] === v ? null : v;
        e.currentTarget.parentElement.querySelectorAll('.chip-select').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        if (state[key]) e.currentTarget.setAttribute('aria-pressed', 'true');
        update();
      } }, labelOf(v))));
    body.append(
      h('div', { class: 'chips-wrap' }, h('button', { class: 'chip chip-select', type: 'button', 'aria-pressed': String(state.mine), onclick: (e) => { state.mine = !state.mine; e.currentTarget.setAttribute('aria-pressed', String(state.mine)); update(); } }, t('custom.mine'))),
      h('div', { class: 'section-label', text: t('exercises.filter.group') }), optChips(GROUPS, 'group', (g) => t(`group.${g}`)),
      h('div', { class: 'section-label', text: t('exercises.filter.equipment') }), optChips(EQUIPMENT, 'equipment', (e) => t(`equipment.${e}`)),
      h('div', { class: 'section-label', text: t('exercises.filter.type') }),
      segmented({ label: t('exercises.filter.type'), value: state.ranked, onChange: (v) => { state.ranked = v; s.close(); update(); exercisesFilterReopen(); },
        options: [{ value: 'all', label: t('exercises.filter.all') }, { value: 'ranked', label: t('exercises.filter.ranked') }, { value: 'unranked', label: t('exercises.filter.unranked') }] }));
    // OUR DESIGN (23.12): the text for this existed but nothing used it. One tap puts every filter back.
    if (activeFilters() > 0) body.append(h('button', { class: 'btn btn-ghost btn-block filter-clear', type: 'button', onclick: () => { state.group = null; state.equipment = null; state.ranked = 'all'; state.mine = false; update(); s.close(); } }, t('exercises.filter.clear')));
    const s = openSheet({ title: t('exercises.filters'), content: body });
    Object.assign(sheet, s);
    function exercisesFilterReopen() { /* keep sheet closed after choosing ranking; groups/equipment toggle in place */ }
  });

  root.append(
    h('div', { class: 'search-row' }, h('div', { class: 'search-box' }, icon('search'), search), filterBtn, h('a', { class: 'icon-btn add-custom', href: '#/custom/new', 'aria-label': t('custom.new') }, icon('plus'))),
    active, count, listBox,
    h('div', { class: 'stack', style: 'padding-block-start:12px' }, h('button', { class: 'btn btn-secondary btn-block missing-btn', type: 'button', onclick: () => openMissingSheet() }, icon('plus'), t('missing.cta'))));
  update();
  return root;
}

export function exerciseDetailScreen(id) {
  const ex = data().byId[id];
  if (!ex) {
    return h('main', { class: 'screen' }, emptyState({ icon: 'exercises', title: t('exercise.notfound'), body: '' }),
      h('a', { class: 'btn btn-secondary btn-block', href: '#/exercises' }, t('exercises.back')));
  }
  const fam = data().families[ex.family];
  let showSecond = false;
  const hasPhoto = !!ex.image;
  const img = h('img', { src: ex.image, alt: nameOf(ex), width: 480, height: 320, decoding: 'async' });
  const imgBtn = h('button', { class: 'ex-photo', type: 'button', 'aria-label': t('exercise.tapImage'), onclick: () => {
    if (!ex.image2) return;
    showSecond = !showSecond; img.src = showSecond ? ex.image2 : ex.image;
  } }, img);
  img.addEventListener('error', () => { imgBtn.replaceChildren(h('span', { class: 'thumb-fallback big' }, icon('workout'))); });
  img.addEventListener('load', () => img.classList.add('loaded')); // ends the skeleton shimmer

  const curve = [];
  if (ex.ranked) {
    curve.push(h('p', { text: t('exercise.curve.ranked', { family: getLanguage() === 'he' ? fam.nameHe : fam.nameEn }) }));
    if (ex.perHand) curve.push(h('p', { class: 'row-sub', text: t('exercise.curve.perhand') }));
    if (ex.bwFactor) curve.push(h('p', { class: 'row-sub', text: t('exercise.curve.bodyweight') }));
    if (ex.type === 'time' || ex.type === 'cardio') curve.push(h('p', { class: 'row-sub', text: t('exercise.curve.duration') }));
    curve.push(h('p', { class: 'row-sub', text: t('exercise.curve.approx') }));
  } else curve.push(h('p', { text: t('exercise.curve.unranked') }));

  const steps = getLanguage() === 'he' ? ex.instructionsHe : ex.instructionsEn;
  return h('main', { class: 'screen ex-detail' },
    h('a', { class: 'back-link', href: '#/exercises' }, icon('chevron', 'chev back-chev'), t('exercises.back')),
    hasPhoto ? imgBtn : null,
    hasPhoto && ex.image2 ? h('p', { class: 'row-sub center', text: t('exercise.tapImage') }) : null,
    h('div', { class: 'ex-title-row' }, h('h1', { class: 'ex-title', text: nameOf(ex) }),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('rename.title'), onclick: () => openRenameSheet(ex, () => window.dispatchEvent(new HashChangeEvent('hashchange'))) }, icon('edit'))),
    ex.custom ? null : h('p', { class: 'ex-title-alt', lang: getLanguage() === 'he' ? 'en' : 'he', dir: 'auto', text: otherName(ex) }),
    h('div', { class: 'ex-meta' },
      h('span', { class: 'chip', text: t(`group.${ex.muscleGroup}`) }),
      h('span', { class: 'chip', text: t(`equipment.${ex.equipment}`) }),
      ex.custom ? h('span', { class: 'chip chip-primary', text: t('custom.mine') }) : null),
    h('button', { class: `card tip exnote-card${noteOf(ex.id) ? ' has' : ''}`, type: 'button', onclick: () => openNoteSheet(ex, () => window.dispatchEvent(new HashChangeEvent('hashchange'))) }, icon('edit'), h('p', { text: noteOf(ex.id) || t('exnote.add') })),
    h('div', { class: 'section-label', text: t('exercise.best') }),
    bestCard(ex),
    weightHint(ex) ? h('button', { class: 'card tip weight-tip', type: 'button', onclick: () => openWeightSheet(ex, () => window.dispatchEvent(new HashChangeEvent('hashchange'))) }, icon('info'), h('p', { text: weightHint(ex) })) : null,
    h('div', { class: 'section-label', text: t('exercise.howto') }),
    steps.length ? stepsList(steps) : h('p', { class: 'row-sub', text: t('custom.nosteps') }),
    h('div', { class: 'section-label', text: t('exercise.muscles') }),
    muscleMap({ muscles: data().muscles, exercise: ex }),
    h('details', { class: 'card ex-curve' }, h('summary', { text: t('exercise.curve') }), curve),
    ex.custom ? h('div', { class: 'stack', style: 'padding-block-start:12px' }, h('a', { class: 'btn btn-secondary btn-block', href: `#/custom/${ex.id}` }, t('custom.edit'))) : null);
}

/** OUR DESIGN (simplify round, Elia 17.12, his own idea): the first two "how to" steps and a "More" button for the rest. */
function stepsList(steps) {
  const FEW = 2;
  const ol = h('ol', { class: 'steps', lang: getLanguage() }, steps.map((s, i) => h('li', { text: s, hidden: i >= FEW })));
  if (steps.length <= FEW + 1) { ol.querySelectorAll('li[hidden]').forEach((li) => { li.hidden = false; }); return ol; }
  const more = button({ label: t('exercise.moreSteps'), variant: 'secondary', block: true, onClick: () => { ol.querySelectorAll('li[hidden]').forEach((li) => { li.hidden = false; }); more.remove(); } });
  return h('div', { class: 'steps-wrap' }, ol, more);
}

/** Working sets of the most recent session with this exercise: "60×8 · 60×8 · 57.5×7". */
function lastSession(ex) {
  for (let i = store.workouts.length - 1; i >= 0; i--) {
    const w = store.workouts[i];
    const e = w.entries.find((x) => x.exerciseId === ex.id);
    const sets = e?.sets.filter((s) => s.done && s.type !== 'warmup' && s.reps > 0);
    if (sets?.length) return { when: w.endedMs ?? w.startedMs, text: sets.map((s) => (Number(s.weight) > 0 ? `${formatKg(s.weight)}×${s.reps}` : String(s.reps))).join(' · ') };
  }
  return null;
}

/** Best set per bar or handle, shown only when more than one bucket has a record (OUR DESIGN, 2026-12-22). */
function barBestsBlock(ex) {
  if (!ex.ranked || !barsFor(ex).length) return null;
  const all = barBests(store.workouts, data().byId);
  const rows = Object.entries(all).filter(([k]) => k === ex.id || k.startsWith(`${ex.id}@`)).sort((a, b) => b[1].rating - a[1].rating);
  if (rows.length < 2) return null;
  const std = barsFor(ex).find((x) => x.std);
  return h('div', { class: 'stack bar-bests' }, h('div', { class: 'section-label', text: t('bars.best.title') }),
    ...rows.map(([, b]) => {
      const tr = tierFor(b.rating);
      const name = b.bar ? barName(b.bar, getLanguage()) : std ? barName(std.id, getLanguage()) : t('bars.none');
      return h('div', { class: 'ex-last bar-best' }, barIcon(b.bar ?? std?.id, 'bar-thumb bar-thumb-sm'), h('span', { class: 'row-sub', text: name }), h('bdi', { class: 'num', dir: 'ltr', text: `${t(`tier.${tr.tier}`)}${tr.division ? ' ' + tr.division : ''} · ${formatNum(b.rating, 0)} · ${formatKg(b.weight ?? 0)}×${b.reps}` }));
    }));
}

/** The card is redrawn in place when a goal changes. */
function bestCard(ex) {
  const host = h('div', { class: 'best-host' });
  const draw = () => host.replaceChildren(bestInner(ex, draw));
  draw();
  announceGoals(); // a goal your best has reached since the last visit (a toast, once)
  return host;
}

function bestInner(ex, redrawBest) {
  const series = e1rmSeries(store.workouts, ex.id, data().byId);
  if (!series.length) return h('section', { class: 'card' }, h('p', { text: t('exercise.best.empty') }));
  const best = Math.max(...series.map((p) => p.v));
  const b = store.bests[ex.id];
  const unit = ex.type === 'time' || ex.type === 'cardio' ? ` ${t('col.sec.short')}` : ex.type === 'weight' || ex.ranked ? ` ${t('unit.kg')}` : ex.type === 'time' || ex.type === 'cardio' ? ` ${t('col.sec.short')}` : '';
  const kids = [h('div', { class: 'bw-now display num', text: `${formatNum(best, 1)}${unit}` }),
    h('p', { class: 'row-sub', text: ex.ranked && ex.type !== 'time' && ex.type !== 'cardio' ? t('exercise.best.e1rm') : t('exercise.best.metric') })];
  kids.push(progressMini(series, unit)); // OUR DESIGN (round 6): removable mini chart, delete this line + progressMini() + its CSS block
  const yr = todayKey().slice(0, 4), yb = yearBest(store.workouts, ex.id, Number(yr), data().byId); // OUR DESIGN (Elia 21.12): this year's best next to the all-time best
  if (yb != null) kids.push(h('p', { class: 'row-sub', 'data-year-best': yr, text: t('exercise.yearBest', { y: yr, n: `${formatNum(yb, 1)}${unit}` }) }));
  kids.push(goalRow(ex, best, unit, redrawBest)); // OUR DESIGN (Elia 21.12): a goal for this exercise, compared with the best above
  if (b) { const tr = tierFor(b.rating); kids.push(h('p', { text: `${t(`tier.${tr.tier}`)}${tr.division ? ' ' + tr.division : ''} · ${formatNum(b.rating, 0)} · ${formatKg(b.weight ?? 0)}×${b.reps}` })); }
  kids.push(barBestsBlock(ex));
  const last = lastSession(ex);
  if (last) kids.push(h('div', { class: 'ex-last' }, h('span', { class: 'row-sub', text: t('exercise.last', { date: formatDate(last.when) }) }), h('bdi', { class: 'num', dir: 'ltr', text: last.text })));
  kids.push(h('div', { class: 'stack', style: 'padding-block-start:8px' },
    ex.ranked ? button({ label: t('need.title'), variant: 'secondary', block: true, onClick: () => openNeedSheet(ex) }) : null,
    h('a', { class: 'btn btn-secondary btn-block', href: `#/progress/${ex.id}` }, t('progress.title'))));
  return h('section', { class: 'card' }, kids);
}

/** OUR DESIGN (round 6): a small trend line of the last sessions plus the change since the first of them.
 *  Self-contained on purpose so it is easy to take out. Needs at least 2 sessions. */
function progressMini(series, unit) {
  const pts = series.slice(-12);
  if (pts.length < 2) return null;
  const W = 300, H = 64, P = 6;
  const vs = pts.map((p) => p.v);
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const rtl = getLanguage() === 'he';
  const xy = pts.map((p, i) => {
    const x = P + (i / (pts.length - 1)) * (W - 2 * P);
    return [rtl ? W - x : x, H - P - ((p.v - lo) / span) * (H - 2 * P)];
  });
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const [lx, ly] = xy[xy.length - 1];
  const area = `${line} L${lx.toFixed(1)} ${H} L${xy[0][0].toFixed(1)} ${H} Z`;
  const svg = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="pm-area" d="${area}"/><path class="pm-line" d="${line}" pathLength="1"/><circle class="pm-dot" cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="4"/></svg>`;
  const d = pts[pts.length - 1].v - pts[0].v;
  const sign = d > 0.05 ? 'up' : d < -0.05 ? 'down' : 'flat';
  const text = sign === 'flat' ? t('exercise.trend.flat', { n: pts.length })
    : t(`exercise.trend.${sign}`, { n: pts.length, d: `${formatNum(Math.abs(d), 1)}${unit}` });
  const box = h('div', { class: `progress-mini pm-${sign}`, role: 'img', 'aria-label': text });
  box.innerHTML = svg;
  box.append(h('p', { class: 'pm-text', text }));
  return box;
}

export { loadData };
