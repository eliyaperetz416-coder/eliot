// A goal for one exercise (OUR DESIGN, Elia 21.12): one row inside the "best" card of the exercise page, a sheet to set the number, and a
// toast the first time your best reaches it. The goal is compared with the same best number the card shows. It never changes ranks or points.
import { h } from './dom.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { button, openSheet, showToast } from './components.js';
import { data } from './data.js';
import { store, goalOfExercise, saveGoal, markGoalsDone } from './store.js';
import { cleanTarget, goalProgress, newlyReached } from '../core/goals.mjs';
import { formatNum } from './format.js';

const nameOf = (ex) => (getLanguage() === 'he' ? ex.nameHe : ex.nameEn);

/** The goal sheet: a number box, save, and (when there is one) remove. onDone runs after a change. */
export function openGoalSheet(ex, unit, onDone) {
  const cur = goalOfExercise(ex.id);
  const input = h('input', { class: 'goal-input', type: 'text', inputmode: 'decimal', pattern: '[0-9]*[.,]?[0-9]*', enterkeyhint: 'done', autocomplete: 'off', dir: 'ltr', maxlength: 7, placeholder: t('goal.ph'), 'aria-label': t('goal.ph'), value: cur ? String(cur.target) : '' });
  const err = h('p', { class: 'row-sub', hidden: true, role: 'alert', text: t('goal.ph') });
  const save = async () => {
    if (cleanTarget(input.value) == null) { err.hidden = false; input.focus(); return; }
    await saveGoal(ex.id, input.value);
    sh.close(); onDone?.();
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  const sh = openSheet({ title: `${t('goal.title')} · ${nameOf(ex)}`, content: h('div', { class: 'stack' },
    h('div', { class: 'field-box' }, input, unit ? h('span', { class: 'field-unit', text: unit.trim() }) : null),
    err,
    h('p', { class: 'row-sub', text: t('goal.hint') }),
    button({ label: t('goal.save'), block: true, onClick: save }),
    cur ? button({ label: t('goal.remove'), variant: 'secondary', block: true, onClick: async () => { await saveGoal(ex.id, null); sh.close(); onDone?.(); } }) : null) });
  setTimeout(() => input.focus(), 50);
  return sh;
}

/** The row inside the best card: a "Set a goal" button, or the goal with a bar (tap it to change); reached shows a "New goal" button. */
export function goalRow(ex, best, unit, redraw) {
  const g = goalOfExercise(ex.id);
  if (!g) return button({ label: t('goal.set'), variant: 'ghost', block: true, onClick: () => openGoalSheet(ex, unit, redraw) });
  const p = goalProgress(best, g.target);
  const label = `${t('goal.line', { n: `${formatNum(g.target, 1)}${unit}` })} · ${p.reached ? t('goal.reached') : t('goal.pct', { p: p.pct })}`;
  return h('button', { class: `goal-row${p.reached ? ' reached' : ''}`, type: 'button', onclick: () => openGoalSheet(ex, unit, redraw), 'aria-label': `${label}. ${t('goal.change')}` },
    h('span', { class: 'goal-text', text: label }),
    h('span', { class: 'goal-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${p.pct}%` })));
}

/** After a workout is saved or an exercise page opens: a toast for each goal your best just reached (once each). */
export async function announceGoals() {
  try {
    if (!Object.keys(store.goals).length) return;
    const byId = data().byId;
    const hit = newlyReached(store.goals, store.workouts, byId);
    if (!hit.length) return;
    await markGoalsDone(hit.map((x) => x.id));
    for (const x of hit.slice(0, 2)) showToast({ message: t('goal.toast', { name: nameOf(byId[x.id]), n: formatNum(x.target, 1) }), duration: 6000 });
  } catch { /* a goal toast is never worth breaking a save */ }
}
