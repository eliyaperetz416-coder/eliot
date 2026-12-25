// Workout history: list; one workout opens read-only; edit (ratings recalculated), save as a saved workout and delete are in its menu.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import * as W from '../core/workout.mjs';
import { wodHistoryDetail, wodHistoryLine } from './wods.js';
import { tierFor } from '../core/ranks.mjs';
import { entryBar, cleanBar, barsFor } from '../core/bars.mjs';
import { barChip, barLabel } from './bar-picker.js';
import { button, emptyState, openSheet, showToast } from './components.js';
import { data } from './data.js';
import { startAgain, saveAsRoutine } from './routines.js';
import { store, commitHistory } from './store.js';
import { formatDate, formatDateTime, formatDuration, formatKg, formatNum } from './format.js';

const nameOf = (ex) => (ex ? (getLanguage() === 'he' ? ex.nameHe : ex.nameEn) : t('exercise.unknown')); // a deleted custom exercise must not break a list

export function historyScreen() {
  const list = [...store.workouts].reverse();
  const byId = data().byId;
  const back = h('a', { class: 'back-link', href: '#/workouts' }, icon('chevron', 'chev back-chev'), t('tab.workouts'));
  if (!list.length) return h('main', { class: 'screen' }, back, h('h1', { class: 'ex-title', text: t('hist.title') }), emptyState({ icon: 'history', title: t('hist.empty.title'), body: t('hist.empty.body') }));
  return h('main', { class: 'screen' }, back, h('h1', { class: 'ex-title', text: t('hist.title') }),
    h('div', { class: 'list', style: 'margin-block-start:12px' }, list.map((w) => h('a', { class: 'row hist-row', href: `#/history/${w.id}` },
      h('span', { class: 'row-main' },
        h('span', { class: 'row-title', text: w.name || formatDate(w.startedMs) }),
        h('span', { class: 'row-sub', text: w.wod ? wodHistoryLine(w) : w.entries.slice(0, 3).map((e) => nameOf(byId[e.exerciseId])).join(' · ') }),
        h('span', { class: 'row-sub num', text: w.wod ? formatDate(w.startedMs) : `${w.name ? formatDate(w.startedMs) + ' · ' : ''}${t('common.sets', { n: w.stats?.workingSets ?? 0 })} · ${formatNum(w.stats?.volume ?? 0, 0)} ${t('unit.kg')}` })),
      (w.stats?.prs ?? 0) ? h('span', { class: 'pr-badge pr-all', text: t('hist.pr', { n: w.stats.prs }) }) : null,
      icon('chevron', 'chev')))));
}

export function historyDetailScreen(id) {
  const orig = store.workouts.find((x) => x.id === id);
  if (orig?.wod) return wodHistoryDetail(orig);
  const byId = data().byId;
  if (!orig) return h('main', { class: 'screen' }, emptyState({ icon: 'history', title: t('hist.notfound'), body: '' }), h('a', { class: 'btn btn-secondary btn-block', href: '#/history' }, t('hist.title')));
  let w = structuredClone(orig);
  // Read first, edit only when asked (document item 12, 25.12). Edit, save-as-saved-workout and delete are behind the three dots.
  let editing = false, kept = false;
  const root = h('main', { class: 'screen hist-detail' });
  const body = h('div', { class: 'stack' });
  const save = button({ label: t('common.save'), block: true, disabled: true, onClick: async () => {
    const list = store.workouts.map((x) => (x.id === id ? w : structuredClone(x)));
    w.entries = w.entries.filter((e) => e.sets.length);
    await commitHistory(list);
    save.disabled = true;
    showToast({ message: t('hist.saved') });
    location.hash = '#/history';
  } });
  const mark = () => { save.disabled = !w.entries.some((e) => e.sets.length); };

  function setLine(entry, s) {
    const ex = byId[entry.exerciseId];
    const tr = s.rating > 0 ? tierFor(s.rating) : null;
    const info = [];
    if (tr && s.type !== 'warmup') info.push(`${formatNum(s.rating, 0)} · ${t(`tier.${tr.tier}`)}${tr.division ? ' ' + tr.division : ''}`);
    if (s.prAllTime) info.push(t('fb.pr.all')); else if (s.prWeekly) info.push(t('fb.pr.week')); else if (s.prFirst) info.push(t('fb.pr.first'));
    const field = (key, integer, label) => {
      const el = h('input', { class: 'set-input', type: 'text', inputmode: integer ? 'numeric' : 'decimal', 'aria-label': label, dir: 'ltr', maxlength: integer ? 5 : 7, value: s[key] ?? '' });
      el.addEventListener('input', () => { const n = el.value.trim() === '' ? null : Number(el.value.replace(',', '.')); s[key] = key === 'weight' || key === 'reps' ? W.saneSetValue(key, n) : (Number.isFinite(n) ? n : null); mark(); });
      return el;
    };
    const typeBtn = h('button', { class: `set-num type-${s.type}`, type: 'button', 'aria-label': t('settype.title'), onclick: () => {
      const sh = openSheet({ title: t('settype.title'), content: h('div', { class: 'list' }, W.SET_TYPES.map((type) => h('button', { class: 'row', type: 'button', onclick: () => { s.type = type; mark(); sh.close(); draw(); } }, h('span', { class: 'row-title', text: t(`settype.${type}`) }), s.type === type ? icon('check') : null))) });
    } }, s.type === 'normal' ? String(s.idx + 1) : { warmup: 'W', drop: 'D', failure: 'F' }[s.type]);
    const cells = [typeBtn];
    const showW = ex.type === 'weight' || ex.type === 'bodyweight';
    if (showW) cells.push(field('weight', false, t('col.kg')));
    cells.push(field('reps', true, t(ex.type === 'time' ? 'col.sec' : ex.type === 'cardio' ? 'col.sec' : 'col.reps')));
    cells.push(h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('log.set.delete'), onclick: () => { entry.sets = entry.sets.filter((x) => x !== s); entry.sets.forEach((x, i) => { x.idx = i; }); mark(); draw(); } }, icon('trash')));
    return h('div', { class: 'set-wrap' }, h('div', { class: `hist-set${showW ? '' : ' no-weight'}` }, cells), info.length ? h('div', { class: 'set-fb' }, info.join(' · ')) : null);
  }

  /** The bar this exercise was done with: a small tag, and a tap changes it (a wrong pick is fixed here; ratings and records are recalculated on save). */
  function barTag(entry) {
    const ex = byId[entry.exerciseId];
    return barChip({ ex, cur: entryBar(entry, ex), extra: 'bar-tag', onPick: (bar) => { const b = cleanBar(ex, bar); entry.bar = b; mark(); draw(); } });
  }

  function drawEdit() {
    body.replaceChildren(...w.entries.filter((e) => e.sets.length).map((entry) => h('section', { class: 'card ent-card' },
      h('a', { class: 'ent-name', href: `#/exercise/${entry.exerciseId}` }, nameOf(byId[entry.exerciseId])),
      barTag(entry),
      entry.sets.map((s) => setLine(entry, s)))));
    const none = !w.entries.some((e) => e.sets.length);
    if (none) body.replaceChildren(h('p', { class: 'row-sub', text: t('hist.nosets') }));
    cancel.hidden = false;
    delInEdit.hidden = !none;
  }

  /** One set in one line: "50 × 10", "45 s", "12 reps". */
  function setText(ex, s) {
    if (ex?.type === 'time') return { text: `${s.reps ?? 0} ${t('col.sec.short')}` };
    if (ex?.type === 'cardio') return { text: `${formatNum((s.reps ?? 0) / 60, 1)} ${t('col.min.short')}` };
    if (Number(s.weight) > 0) return { text: `${ex?.type === 'bodyweight' ? '+' : ''}${formatKg(s.weight)} × ${s.reps ?? 0}`, ltr: true };
    return { text: `${s.reps ?? 0} ${t('col.reps')}` };
  }

  function readCard(entry) {
    const ex = byId[entry.exerciseId];
    const bar = ex && barsFor(ex).length ? barLabel(ex, entryBar(entry, ex)) : null;
    let n = 0;
    return h('section', { class: 'card ent-card hist-card' },
      h('div', { class: 'hist-card-head' },
        h('a', { class: 'ent-name', href: `#/exercise/${entry.exerciseId}` }, nameOf(ex)),
        bar ? h('span', { class: 'hist-bar row-sub', text: bar }) : null),
      entry.sets.map((s) => {
        if (s.type !== 'warmup') n++;
        const v = setText(ex, s);
        return h('div', { class: 'hist-line' },
          h('span', { class: `hist-n num type-${s.type}`, 'aria-label': `${t('col.set')}: ${t(`settype.${s.type}`)}`, text: s.type === 'normal' ? String(n) : { warmup: 'W', drop: 'D', failure: 'F' }[s.type] }),
          h('span', { class: 'hist-v num', dir: v.ltr ? 'ltr' : 'auto', text: v.text }),
          s.type !== 'warmup' && (s.prAllTime || s.prWeekly) ? h('span', { class: 'hist-pr', text: t('hist.prTag') }) : null);
      }));
  }

  const confirmDelete = () => {
    const sh = openSheet({ title: t('hist.delete.title'), content: h('div', { class: 'stack' }, h('p', { text: t('hist.delete.confirm') }),
      button({ label: t('common.delete'), variant: 'danger', block: true, onClick: async () => {
        sh.close();
        await commitHistory(store.workouts.filter((x) => x.id !== id).map((x) => structuredClone(x)), [id]);
        showToast({ message: t('hist.deleted') });
        location.hash = '#/history';
      } }), button({ label: t('common.cancel'), variant: 'secondary', block: true, onClick: () => sh.close() })) });
  };
  // OUR DESIGN (24.12): an old workout can be done again, or kept as one of your saved workouts
  const menu = () => {
    const act = (label, ic, fn, cls = '', disabled = false) => h('button', { class: `row ${cls}`, type: 'button', disabled, onclick: () => { sh.close(); fn(); } },
      h('span', { class: 'row-icon' }, icon(ic)), h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: label })));
    const content = h('div', { class: 'list' },
      act(t('hist.edit'), 'edit', () => { editing = true; draw(); window.scrollTo(0, 0); }),
      act(t('hist.asroutine'), 'workout', async () => {
        kept = true; // one saved workout per visit, not one per tap
        if (!(await saveAsRoutine(w, orig.name || t('hist.asroutine.name', { date: formatDate(orig.startedMs) })))) kept = false;
      }, 'hist-keep', kept),
      act(t('common.delete'), 'trash', confirmDelete, 'danger-row'));
    const sh = openSheet({ title: orig.name || formatDate(orig.startedMs), content });
  };

  const cancel = button({ label: t('common.cancel'), variant: 'secondary', block: true, onClick: () => { w = structuredClone(orig); editing = false; save.disabled = true; draw(); window.scrollTo(0, 0); } });
  const delInEdit = button({ label: t('common.delete'), variant: 'danger', icon: 'trash', block: true, onClick: confirmDelete });

  function draw() {
    const stats = orig.stats ?? {};
    const fact = (label, value) => h('span', { class: 'ent-fact' }, h('span', { class: 'ent-fact-label', text: label }), h('span', { class: 'ent-fact-value num', dir: 'auto', text: value }));
    const head = [
      h('div', { class: 'hist-top' },
        h('a', { class: 'back-link', href: '#/history' }, icon('chevron', 'chev back-chev'), t('hist.title')),
        editing ? null : h('button', { class: 'icon-btn hist-menu', type: 'button', 'aria-label': t('hist.menu'), onclick: menu }, icon('more'))),
      h('h1', { class: 'ex-title', text: orig.name || formatDate(orig.startedMs) }),
      h('p', { class: 'ex-title-alt num', text: formatDateTime(orig.startedMs) }),
    ];
    if (editing) {
      drawEdit();
      root.replaceChildren(...head, body, h('p', { class: 'row-sub', text: t('hist.recalc') }),
        h('div', { class: 'stack', style: 'padding-block-start:12px' }, save, cancel, delInEdit));
      return;
    }
    const entries = w.entries.filter((e) => e.sets.length);
    root.replaceChildren(...head, ...[
      h('div', { class: 'ent-facts hist-stats' },
        fact(t('hist.stat.time'), formatDuration(stats.durationSec ?? 0)),
        fact(t('hist.stat.volume'), `${formatNum(stats.volume ?? 0, 0)} ${t('unit.kg')}`),
        fact(t('hist.stat.prs'), String(stats.prs ?? 0))),
      orig.notes ? h('p', { class: 'ent-notes', text: orig.notes }) : null,
      h('div', { class: 'stack' }, entries.length ? entries.map(readCard) : h('p', { class: 'row-sub', text: t('hist.nosets') })),
      button({ label: t('hist.again'), icon: 'refresh', block: true, onClick: () => startAgain(w) }),
    ].filter(Boolean));
    root.lastChild.classList.add('hist-again');
  }
  draw();
  return root;
}
