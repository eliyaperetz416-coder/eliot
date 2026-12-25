// Saved workouts: prepare them in advance, then pick "which workout today?" when starting.
import { h } from './dom.js';
import { shareButton } from './share-workout.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import * as R from '../core/routines.mjs';
import { previousPerformance } from '../core/workout.mjs';
import { applyLastBars, cleanBar } from '../core/bars.mjs';
import { barChip, barLabel } from './bar-picker.js';
import { nextPlanDay, planDayId, templateRoutines, ROUTINE_TEMPLATES } from '../core/generator.mjs';
import { suggestLoad, bestE1RM, stepFor } from '../core/progression.mjs';
import { button, emptyState, exThumb, list, listRow, miniStepper, numberField, openSheet, showToast } from './components.js';
import { data } from './data.js';
import { store, saveRoutine, deleteRoutine, saveFolder, removeFolder, setDraft, clearMakeup } from './store.js';
import { openExercisePicker } from './picker.js';
import { keepAwake } from './wakelock.js';
import { unlockAudio } from './rest-timer.js';
import { formatClock } from '../core/timer.mjs';
import { planDayLabel } from './plan-names.js';

const nameOf = (ex) => (ex ? (getLanguage() === 'he' ? ex.nameHe : ex.nameEn) : t('exercise.unknown')); // a deleted custom exercise must not break a list
/** Optional planned weight for an exercise in a saved workout; empty = use the weight from the last time. */
function weightField(e, onChange) {
  const f = numberField({ id: `rw-${e.id}`, label: t('routines.weight'), unit: t('unit.kg'), value: e.weight == null ? '' : String(e.weight) });
  const input = f.querySelector('input');
  input.placeholder = t('routines.weight.ph');
  input.addEventListener('input', () => onChange(input.value));
  return h('div', { style: 'padding-block-start:10px' }, f);
}
/** Warm-up sets planned ahead (v1.52): how many, and each one's weight (empty = automatic share of the working weight) and reps. */
function warmupBox(r, e, save, redraw) {
  const n = e.warmups?.length ?? 0;
  const base = e.weight ?? previousPerformance(store.workouts, e.exerciseId, Infinity, e.bar).find((s) => s.type !== 'warmup')?.weight ?? null;
  const pcts = R.warmupPcts(n);
  const rows = (e.warmups ?? []).map((w, i) => {
    const auto = R.warmupWeight(base, pcts[i]);
    const f = numberField({ id: `rw-${e.id}-w${i}`, label: t('routines.warmup.n', { n: i + 1, pct: pcts[i] }), unit: t('unit.kg'), value: w.weight == null ? '' : String(w.weight) });
    const input = f.querySelector('input');
    input.placeholder = auto != null ? t('routines.warmup.auto', { kg: auto }) : t('routines.warmup.autoPct', { pct: pcts[i] });
    input.addEventListener('input', () => { R.updateWarmup(r, e.id, i, { weight: input.value }); save(); });
    return h('div', { class: 'warmup-row' }, f,
      miniStepper({ label: t('routines.warmup.reps'), value: w.reps, min: 1, max: 30, onChange: (v) => { R.updateWarmup(r, e.id, i, { reps: v }); save(); } }));
  });
  return h('div', { class: 'warmup-box' },
    miniStepper({ label: t('routines.warmups'), value: n, min: 0, max: R.MAX_WARMUPS, onChange: (v) => { R.setWarmupCount(r, e.id, v); save(); redraw(); } }),
    n ? h('p', { class: 'row-sub', text: t('routines.warmup.hint') }) : null, ...rows);
}
const go = (hash) => { if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; };

/* ---------- starting workouts ---------- */
function begin(draft) { unlockAudio(); applyLastBars(draft, store.workouts, data().byId); setDraft(draft); keepAwake(true); go('#/workout'); }

export function startFromRoutine(r) {
  const prev = (id, bar) => previousPerformance(store.workouts, id, Infinity, bar);
  begin(R.draftFromEntries(r.entries, { name: r.name, routineId: r.id, previous: prev }));
}

/** History > "do it again" (OUR DESIGN, 24.12). An open workout is never replaced. */
export function startAgain(workout) {
  if (store.draft) { showToast({ message: t('hist.again.open'), actionLabel: t('hist.again.go'), duration: 6000, onAction: () => go('#/workout') }); return; }
  const previous = (id, bar) => previousPerformance(store.workouts, id, Infinity, bar);
  begin(R.againDraft(workout, data().byId, { previous }));
}
/** History > "save as saved workout" (OUR DESIGN, 24.12). Returns false when there is nothing to save. */
export async function saveAsRoutine(workout, name) {
  const r = R.routineFromWorkout(workout, data().byId, { name });
  if (!r.entries.length) return false;
  await saveRoutine(r);
  showToast({ message: t('hist.asroutine.done'), actionLabel: t('hist.asroutine.open'), duration: 6000, onAction: () => go(`#/routine/${r.id}`) });
  return true;
}

/** Working sets of earlier sessions of an exercise, newest first. */
export function historyOf(exerciseId, limit = 3) {
  const out = [];
  for (const w of [...store.workouts].sort((a, b) => b.startedMs - a.startedMs)) {
    const e = w.entries.find((x) => x.exerciseId === exerciseId);
    const sets = e?.sets.filter((s) => s.done && s.type !== 'warmup' && s.reps > 0).map((s) => ({ weight: s.weight, reps: s.reps }));
    if (sets?.length) out.push(sets);
    if (out.length >= limit) break;
  }
  return out;
}

export function startFromPlanDay(plan, day) {
  const byId = data().byId;
  const sessions = new Map();
  const suggest = (e) => {
    const ex = byId[e.exerciseId];
    if (!ex || ex.type === 'time' || ex.type === 'cardio') return { weight: null, action: 'hold' };
    if (!sessions.has(ex.id)) sessions.set(ex.id, historyOf(ex.id));
    const hist = sessions.get(ex.id);
    const sg = suggestLoad({ ex, target: { sets: e.sets, repsMin: e.repsMin, repsMax: e.repsMax }, history: hist, e1rm: bestE1RM(hist), goal: plan.goal });
    if (day.deload && sg.weight) { const step = stepFor(ex); return { ...sg, weight: Math.max(step, Math.floor((sg.weight * 0.9) / step) * step), action: 'deload' }; }
    return sg;
  };
  begin(R.draftFromEntries(day.entries, { name: planDayLabel(plan, day), planDayId: planDayId(plan, day.week, day.day), suggest, previous: (id, bar) => previousPerformance(store.workouts, id, Infinity, bar) }));
}

/** One-time make-up workout: not linked to a saved workout or plan, so nothing there changes. */
export function startMakeup(m) {
  begin(R.draftFromEntries(m.entries, { name: m.name ? t('makeup.name', { name: m.name }) : t('makeup.title'), previous: (id, bar) => previousPerformance(store.workouts, id, Infinity, bar) }));
  clearMakeup();
}

export function activePlan() { return store.plans[store.plans.length - 1] ?? null; }

/** "Which workout today?" */
export function openChooseWorkout() {
  const body = h('div', { class: 'stack' });
  const sh = openSheet({ title: t('choose.title'), content: body, tall: true });
  const plan = activePlan();
  const next = plan ? nextPlanDay(plan) : null;
  const pick = (fn) => () => { sh.close(); fn(); };
  const row = (title, sub, ic, onClick, extra = null) => h('button', { class: 'row', type: 'button', onclick: onClick },
    h('span', { class: 'row-icon' }, icon(ic)), h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: title }), sub ? h('span', { class: 'row-sub', text: sub }) : null), extra);
  if (next) {
    body.append(h('div', { class: 'section-label', text: t('choose.plan') }),
      h('div', { class: 'list' }, row(planDayLabel(plan, next), t('choose.plan.sub', { week: next.week, day: next.day }), 'bolt', pick(() => startFromPlanDay(plan, next)))));
  }
  body.append(h('div', { class: 'section-label', text: t('choose.mine') }));
  if (!store.routines.length) {
    body.append(h('p', { class: 'row-sub', text: t('choose.none') }), button({ label: t('routines.new'), variant: 'secondary', block: true, onClick: pick(() => newRoutineAndOpen()) }));
  } else {
    for (const g of R.groupByFolder(store.folders, store.routines)) {
      if (!g.routines.length) continue;
      if (g.folder) body.append(h('div', { class: 'row-sub folder-label', text: g.folder.name }));
      body.append(h('div', { class: 'list' }, g.routines.map((r) => row(r.name || t('routines.untitled'), t('routines.count', { n: r.entries.length }), 'workout', pick(() => startFromRoutine(r))))));
    }
  }
  const last = store.workouts[store.workouts.length - 1];
  body.append(h('div', { class: 'section-label', text: t('choose.other') }),
    h('div', { class: 'list' },
      last ? row(t('wk.repeat'), last.name || null, 'refresh', pick(() => begin(R.draftFromEntries(last.entries.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets.length, repsMin: 8, repsMax: 12, restSec: e.restSec, ...(e.bar !== undefined ? { bar: e.bar } : {}) })), { name: last.name, previous: (id, bar) => previousPerformance(store.workouts, id, Infinity, bar) })))) : null,
      row(t('choose.empty'), t('choose.empty.sub'), 'close', pick(() => { import('./workout.js').then((m) => m.startWorkout()); }))));
}

/* ---------- list screen ---------- */
function nameForTemplate(key) {
  if (['chest', 'back', 'shoulders'].includes(key)) return t(`group.${key}`);
  if (key === 'arms') return t('tpl.arms');
  return t(`plan.day.${key}`);
}

function templateSheet() {
  const sh = openSheet({ title: t('routines.fromTemplate'), content: h('div', { class: 'list' }, Object.keys(ROUTINE_TEMPLATES).map((id) =>
    h('button', { class: 'row', type: 'button', onclick: async () => {
      sh.close();
      const ctx = { exercises: data().exercises, ratios: data().ratios };
      const folder = R.newFolder(t(`tpl.${id}`));
      const made = templateRoutines(id, ctx, { seed: Date.now() });
      const multi = made.length > 1;
      if (multi) await saveFolder(folder);
      for (const m of made) {
        const r = R.newRoutine({ name: nameForTemplate(m.nameKey), folderId: multi ? folder.id : null });
        r.entries = m.entries.map((e) => R.routineEntry(data().byId[e.exerciseId], e));
        await saveRoutine(r);
      }
      showToast({ message: t('routines.created', { n: made.length }) });
      go('#/workouts');
    } }, h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: t(`tpl.${id}`) }), h('span', { class: 'row-sub', text: t(`tpl.${id}.sub`) })), icon('chevron', 'chev')))) });
}

function routineMenu(r, rerender) {
  const body = h('div');
  const sh = openSheet({ title: r.name || t('routines.untitled'), content: body });
  const act = (label, ic, fn, cls = '') => h('button', { class: `row ${cls}`, type: 'button', onclick: async () => { sh.close(); await fn(); rerender(); } }, h('span', { class: 'row-icon' }, icon(ic)), h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: label })));
  body.append(h('div', { class: 'list' },
    act(t('routines.duplicate'), 'refresh', () => saveRoutine(R.duplicateRoutine(r, Date.now(), ` ${t('routines.copy')}`))),
    act(t('routines.moveTo'), 'chevron', async () => { await moveSheet(r); }),
    act(t('common.delete'), 'trash', () => confirmDelete(r), 'danger-row')));
}
function moveSheet(r) {
  return new Promise((resolve) => {
    const sh = openSheet({ title: t('routines.moveTo'), content: h('div', { class: 'list' },
      [{ id: null, name: t('routines.noFolder') }, ...store.folders].map((f) => h('button', { class: 'row', type: 'button', onclick: async () => { sh.close(); R.moveToFolder(r, f.id); await saveRoutine(r); resolve(); } }, h('span', { class: 'row-title', text: f.name }), (r.folderId ?? null) === f.id ? icon('check') : null))) });
  });
}
function confirmDelete(r) {
  return new Promise((resolve) => {
    const sh = openSheet({ title: t('routines.delete.title'), content: h('div', { class: 'stack' }, h('p', { text: t('routines.delete.confirm', { name: r.name || t('routines.untitled') }) }),
      button({ label: t('common.delete'), variant: 'danger', block: true, onClick: async () => { sh.close(); await deleteRoutine(r.id); resolve(); } }),
      button({ label: t('common.cancel'), variant: 'secondary', block: true, onClick: () => { sh.close(); resolve(); } })) });
  });
}
function folderSheet(folder, rerender) {
  const input = h('input', { class: 'text-input', type: 'text', maxlength: 40, value: folder?.name ?? '', placeholder: t('folder.name'), 'aria-label': t('folder.name') });
  const sh = openSheet({ title: folder ? t('folder.rename') : t('folder.new'), content: h('div', { class: 'stack' },
    h('div', { class: 'field-box' }, input),
    button({ label: t('common.save'), block: true, onClick: async () => { const n = input.value.trim(); if (!n) return; sh.close(); await saveFolder(folder ? R.renameFolder(folder, n) : R.newFolder(n)); rerender(); } }),
    folder ? button({ label: t('folder.delete'), variant: 'danger', block: true, onClick: async () => { sh.close(); const folders = R.deleteFolder(store.folders, store.routines, folder.id); await removeFolder(folder.id, folders, store.routines); rerender(); } }) : null) });
  input.focus();
}

/** The Workouts tab: your saved workouts first, then plan my week, plans and the exercise library (OUR DESIGN). */
/** The "+" on Workouts: a new workout, one from a template, or a new folder (OUR DESIGN, redesign). */
function addSheet(redraw) {
  const sh = openSheet({ title: t('wk.add'), content: list([
    listRow({ title: t('routines.new'), icon: 'workout', onClick: () => { sh.close(); newRoutineAndOpen(); } }),
    listRow({ title: t('routines.fromTemplate'), icon: 'bolt', onClick: () => { sh.close(); templateSheet(); } }),
    listRow({ title: t('folder.new'), icon: 'plus', onClick: () => { sh.close(); folderSheet(null, redraw); } }),
  ]) });
}

export function workoutsScreen() {
  const root = h('main', { class: 'screen' });
  const tile = (href, ic, label, n) => h('a', { class: 'wk-tile', href }, icon(ic), h('span', { class: 'wk-tile-label', text: label }), n != null ? h('span', { class: 'wk-tile-n num', text: String(n) }) : null);
  function draw() {
    const empty = !store.routines.length && !store.folders.length;
    const kids = [
      h('header', { class: 'screen-head' }, h('h1', { text: t('tab.workouts') }),
        h('a', { class: 'icon-btn', href: '#/history', 'aria-label': t('hist.title') }, icon('history')),
        h('button', { class: 'icon-btn wk-add', type: 'button', 'aria-label': t('wk.add'), onclick: () => addSheet(draw) }, icon('plus'))),
      h('nav', { class: 'wk-tiles', 'aria-label': t('wk.more') },
        tile('#/wods', 'flame', t('wods.title'), data().wods?.wods?.length ?? 0),
        tile('#/schedule', 'calendar', t('home.sched.plan')),
        tile('#/plans', 'bolt', t('plans.title'), store.plans.length || null),
        tile('#/exercises', 'exercises', t('wk.library'), data().exercises.length)),
    ];
    if (empty) kids.push(h('p', { class: 'row-sub wk-hint', text: t('routines.hint') }), emptyState({ icon: 'workout', title: t('routines.empty.title'), body: t('routines.empty.body') }));
    for (const g of R.groupByFolder(store.folders, store.routines)) {
      if (!g.folder && !g.routines.length) continue;
      if (g.folder) kids.push(h('div', { class: 'folder-head' }, h('span', { class: 'section-label', text: g.folder.name }), h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('folder.rename'), onclick: () => folderSheet(g.folder, draw) }, icon('more'))));
      if (!g.routines.length) { kids.push(h('p', { class: 'row-sub', text: t('folder.empty') })); continue; }
      kids.push(h('div', { class: 'list' }, g.routines.map((r) => h('div', { class: 'row routine-row' },
        h('a', { class: 'row-main routine-link', href: `#/routine/${r.id}` }, h('span', { class: 'row-title', text: r.name || t('routines.untitled') }),
          h('span', { class: 'row-sub num', text: t('routines.count', { n: r.entries.length }) })),
        h('button', { class: 'icon-btn wk-play', type: 'button', 'aria-label': t('routines.start'), onclick: () => startFromRoutine(r), disabled: !r.entries.length }, icon('play')),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('entry.menu'), onclick: () => routineMenu(r, draw) }, icon('more'))))));
    }
    root.replaceChildren(...kids);
  }
  draw();
  return root;
}

/* ---------- editor ---------- */
/** Creates an empty saved workout and opens it (only from the app's own buttons). */
export async function newRoutineAndOpen() {
  const r = R.newRoutine({});
  await saveRoutine(r);
  go(`#/routine/${r.id}`);
}

export function routineEditScreen(id) {
  const r = store.routines.find((x) => x.id === id);
  // Security nightly 2026-12-13 (OUR DESIGN): an address alone never creates data. A link to an unknown saved workout
  // (or the old "#/routine/new") shows "not found"; the app's own "New workout" buttons create it (newRoutineAndOpen).
  if (!r) return h('main', { class: 'screen' }, emptyState({ icon: 'workout', title: t('routines.notfound'), body: '' }), h('a', { class: 'btn btn-secondary btn-block', href: '#/routines' }, t('routines.title')));
  const byId = data().byId;
  const root = h('main', { class: 'screen rt-edit' });
  const save = () => saveRoutine(r);
  // One exercise per row, one open at a time (document item 5, 25.12). OUR DESIGN: the first one starts open;
  // openId: undefined = the first, null = all closed. `more` remembers whose planned weight / warm-up part is open.
  let openId;
  const more = new Set();
  const openOne = (id) => { openId = id; draw(); };

  /** Move and delete (the three dots). */
  function entryMenu(e, i, ex) {
    const body = h('div');
    const sh = openSheet({ title: nameOf(ex), content: body });
    const act = (label, ic, fn, cls = '', iconCls = '') => h('button', { class: `row ${cls}`, type: 'button', onclick: () => { sh.close(); fn(); save(); draw(); } },
      h('span', { class: 'row-icon' }, icon(ic, iconCls)), h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: label })));
    body.append(h('div', { class: 'list' },
      i > 0 ? act(t('entry.up'), 'chevron', () => R.moveEntry(r, e.id, -1), '', 'up-chev') : null,
      i < r.entries.length - 1 ? act(t('entry.down'), 'chevron', () => R.moveEntry(r, e.id, 1), '', 'down-chev') : null,
      act(t('entry.remove'), 'trash', () => R.removeEntry(r, e.id), 'danger-row')));
  }

  /** Sets, reps and rest: tapping one of the three squares opens them all. */
  function numbersSheet(e, ex) {
    const body = h('div', { class: 'ms-grid' });
    const sh = openSheet({ title: nameOf(ex), content: body });
    const change = (patch) => {
      const max = e.repsMax;
      R.updateEntry(r, e.id, patch); save(); draw();
      if (e.repsMax !== max && patch.repsMax === undefined) fill(); // a higher minimum pushes the maximum up
    };
    const fill = () => body.replaceChildren(
      miniStepper({ label: t('routines.sets'), value: e.sets, min: 1, max: 10, onChange: (v) => change({ sets: v }) }),
      miniStepper({ label: t('entry.rest'), value: e.restSec, min: 15, max: 600, step: 15, format: formatClock, onChange: (v) => change({ restSec: v }) }),
      miniStepper({ label: t('routines.repsMin'), value: e.repsMin, min: 1, max: 60, onChange: (v) => change({ repsMin: v }) }),
      miniStepper({ label: t('routines.repsMax'), value: e.repsMax, min: 1, max: 60, onChange: (v) => change({ repsMax: v }) }));
    fill();
    return sh;
  }

  const repsText = (e) => `${e.repsMin}-${e.repsMax}`;
  /** "3 × 8-10 · rope · rest 1:00": the bar only when one was picked for this saved workout. */
  function summaryOf(e, ex) {
    const bar = ex && typeof e.bar === 'string' ? cleanBar(ex, e.bar) : null;
    return [`${e.sets} × ${repsText(e)}`, bar ? barLabel(ex, bar) : null, t('routines.summary.rest', { rest: formatClock(e.restSec) })].filter(Boolean).join(' · ');
  }
  const moreText = (e) => t('routines.more', { list: [
    e.weight != null ? t('routines.more.weightSet', { kg: e.weight }) : t('routines.more.weight'),
    e.warmups?.length ? t('routines.more.warmupSet', { n: e.warmups.length }) : t('routines.more.warmup'),
  ].join(', ') });

  const dots = (e, i, ex) => h('button', { class: 'icon-btn rt-dots', type: 'button', 'aria-label': t('entry.menu'), onclick: () => entryMenu(e, i, ex) }, icon('more'));
  const fact = (label, value, onClick) => h('button', { class: 'ent-fact', type: 'button', onclick: onClick }, h('span', { class: 'ent-fact-label', text: label }), h('span', { class: 'ent-fact-value num', dir: 'auto', text: value }));

  function closedCard(e, i, ex) {
    return h('section', { class: 'card ent-card rt-row' },
      h('button', { class: 'rt-main', type: 'button', 'aria-expanded': 'false', onclick: () => openOne(e.id) },
        h('span', { class: 'rt-name', text: nameOf(ex) }), h('span', { class: 'rt-sub row-sub num', text: summaryOf(e, ex) })),
      dots(e, i, ex),
      h('button', { class: 'icon-btn rt-toggle', type: 'button', tabindex: '-1', 'aria-hidden': 'true', onclick: () => openOne(e.id) }, icon('chevron', 'down-chev')));
  }

  function openCard(e, i, ex) {
    const moreLabel = h('span', { text: moreText(e) });
    const box = h('details', { class: 'rt-more', open: more.has(e.id) },
      h('summary', {}, moreLabel, icon('chevron', 'down-chev')),
      weightField(e, (v) => { R.updateEntry(r, e.id, { weight: v }); save(); moreLabel.textContent = moreText(e); }),
      warmupBox(r, e, save, draw));
    box.addEventListener('toggle', () => { if (box.open) more.add(e.id); else more.delete(e.id); });
    return h('section', { class: 'card ent-card rt-open' },
      h('header', { class: 'ent-head' },
        ex ? h('a', { class: 'ent-name', href: `#/exercise/${ex.id}` }, nameOf(ex)) : h('span', { class: 'ent-name', text: nameOf(ex) }),
        dots(e, i, ex),
        h('button', { class: 'icon-btn rt-toggle', type: 'button', 'aria-expanded': 'true', 'aria-label': t('routines.collapse'), onclick: () => openOne(null) }, icon('chevron', 'up-chev'))),
      h('div', { class: 'target-line ent-setup' },
        ex ? barChip({ ex, cur: e.bar === undefined ? undefined : cleanBar(ex, e.bar), auto: true, onPick: (bar) => { R.setRoutineBar(r, e.id, ex, bar); save(); draw(); } }) : null,
        h('div', { class: 'ent-facts' },
          fact(t('routines.sets'), String(e.sets), () => numbersSheet(e, ex)),
          fact(t('col.reps'), repsText(e), () => numbersSheet(e, ex)),
          fact(t('entry.rest'), formatClock(e.restSec), () => numbersSheet(e, ex)))),
      box);
  }

  function draw() {
    const y = window.scrollY;
    const name = h('input', { class: 'live-name routine-name', type: 'text', maxlength: 60, value: String(r.name ?? ''), placeholder: t('routines.namePlaceholder'), 'aria-label': t('routines.namePlaceholder') });
    name.addEventListener('input', () => { r.name = name.value; r.updatedMs = Date.now(); save(); });
    const folderChips = store.folders.length ? h('div', { class: 'chips-wrap', style: 'padding-block:8px' },
      [{ id: null, name: t('routines.noFolder') }, ...store.folders].map((f) => h('button', { type: 'button', class: 'chip chip-select', 'aria-pressed': String((r.folderId ?? null) === f.id), onclick: () => { R.moveToFolder(r, f.id); save(); draw(); } }, f.name))) : null;
    const opened = openId === undefined ? r.entries[0]?.id : openId;
    const cards = r.entries.map((e, i) => (e.id === opened ? openCard : closedCard)(e, i, byId[e.exerciseId]));
    const notes = h('textarea', { class: 'notes-input', rows: 3, maxlength: 2000, placeholder: t('routines.notes'), 'aria-label': t('routines.notes') }, r.notes ?? '');
    notes.addEventListener('input', () => { r.notes = R.cleanRoutineNote(notes.value); save(); });
    root.replaceChildren(
      h('a', { class: 'back-link', href: '#/workouts' }, icon('chevron', 'chev back-chev'), t('tab.workouts')),
      h('div', { class: 'field-box routine-name-box' }, name), folderChips,
      h('div', { class: 'stack', style: 'padding-block-start:12px' },
        cards.length ? cards : [emptyState({ icon: 'workout', title: t('routines.edit.empty.title'), body: t('routines.edit.empty.body') })],
        button({ label: t('live.addExercise'), variant: 'secondary', icon: 'workout', block: true, onClick: () => openExercisePicker({ title: t('pick.title'), onPick: (list) => { const at = r.entries.length; R.addToRoutine(r, list); openId = r.entries[at]?.id ?? openId; save(); draw(); } }) }),
        notes,
        button({ label: t('routines.startNow'), block: true, icon: 'bolt', onClick: () => { if (r.entries.length) startFromRoutine(r); } }),
        shareButton(() => r.name || t('routines.untitled'), () => r.entries),
        h('div', { class: 'btn-pair' },
          button({ label: t('routines.duplicate'), variant: 'secondary', onClick: async () => { const c = R.duplicateRoutine(r, Date.now(), ` ${t('routines.copy')}`); await saveRoutine(c); go(`#/routine/${c.id}`); } }),
          button({ label: t('common.delete'), variant: 'danger', onClick: async () => { await confirmDelete(r); if (!store.routines.some((x) => x.id === r.id)) go('#/routines'); } }))));
    window.scrollTo(0, y);
  }
  draw();
  root._dispose = () => { if (!String(r.name ?? '').trim() && !r.entries.length) deleteRoutine(r.id); };
  return root;
}
