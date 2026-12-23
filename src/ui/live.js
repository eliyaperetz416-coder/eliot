// Live workout screen: exercise cards, set rows with previous performance, big V button, rest timer, autosave.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import * as W from '../core/workout.mjs';
import { barsFor, barName, entryBar, entryKey, applyLastBars } from '../core/bars.mjs';
import { completeSet, reopenSet, refreshWorkout, feedbackOf, entryFinished } from '../core/live.mjs';
import { button, emptyState, exThumb, openSheet, showToast } from './components.js';
import { data } from './data.js';
import { store, touchDraft, bodyweightKg, baseOf, noteOf } from './store.js';
import { noteBox } from './exercise-note.js';
import { openExercisePicker } from './picker.js';
import { startRestTimer, unlockAudio } from './rest-timer.js';
import { haptic } from './feel.js';
import { openFinishSheet } from './post-ui.js';
import { openRenameSheet } from './rename.js';
import { weightChip, openWeightSheet } from './weight-info.js';
import { plateBase, platesPerSide, handFactor, shownKg, storedKg } from '../core/load.mjs';
import { getSettings } from './storage.js';
import { formatDuration, formatKg } from './format.js';
import { formatClock } from '../core/timer.mjs';

const nameOf = (ex) => (getLanguage() === 'he' ? ex.nameHe : ex.nameEn);
const LETTER = { warmup: 'W', drop: 'D', failure: 'F' };

/** Which inputs an exercise uses. 'time' stores seconds, 'cardio' shows minutes but stores seconds (in `reps`). */
function layoutOf(ex) {
  if (ex.type === 'time') return { weight: false, repsLabel: 'col.sec' };
  if (ex.type === 'cardio') return { weight: false, repsLabel: 'col.min', minutes: true };
  return { weight: true, weightLabel: ex.type === 'bodyweight' ? 'col.added' : 'col.kg', repsLabel: 'col.reps' };
}
const repsShown = (ex, reps) => (reps == null ? '' : layoutOf(ex).minutes ? String(Math.round((reps / 60) * 10) / 10) : String(reps));

function numInput({ value, placeholder, integer, label, onInput, onChange }) {
  const el = h('input', { class: 'set-input', type: 'text', inputmode: integer ? 'numeric' : 'decimal', pattern: integer ? '[0-9]*' : '[0-9]*[.,]?[0-9]*', enterkeyhint: 'done', autocomplete: 'off', dir: 'ltr', maxlength: integer ? 5 : 7, value: value ?? '', placeholder: placeholder ?? '', 'aria-label': label });
  el.addEventListener('input', () => onInput(el.value));
  el.addEventListener('change', () => onChange?.(el.value));
  el.addEventListener('focus', () => el.select?.());
  return el;
}

/** "Per side 35 kg: 20 + 15". '' when there is nothing to load. OUR DESIGN. */
function platesText(total, base) {
  const r = platesPerSide(Number(total), base);
  if (!r) return '';
  if (!r.perSide) return t('plates.barOnly');
  const list = `\u2066${r.plates.map((p) => formatKg(p)).join(' + ')}\u2069`; // keep "20 + 15" left to right in Hebrew too
  return t(r.left ? 'plates.sideLeft' : 'plates.side', { side: formatKg(r.perSide), list: list || '–', left: formatKg(r.left) });
}

export function liveScreen() {
  const w = store.draft;
  const byId = data().byId;
  const root = h('main', { class: 'screen live' });
  const entriesBox = h('div', { class: 'stack' });
  const elapsed = h('span', { class: 'live-clock display num' });
  const barFill = h('i', {});
  const progress = h('div', { class: 'live-bar', role: 'progressbar', 'aria-valuemin': 0 }, barFill);
  // Focus mode (OUR DESIGN, redesign): one exercise is open at a time. openId = the one you tapped (or just added);
  // null = the first one not finished yet. flash = the set you just ticked: its feedback line shows for 1.2 s.
  let openId = null, flash = null;
  const finished = entryFinished;
  const prevCache = new Map();
  // "last time" follows the bar you picked: rope numbers are not shown next to a straight bar (OUR DESIGN, 2026-12-22)
  const prevOf = (entry) => {
    const key = entryKey(entry, byId[entry.exerciseId]);
    if (!prevCache.has(key)) prevCache.set(key, W.previousPerformance(store.workouts, entry.exerciseId, Infinity, entryBar(entry, byId[entry.exerciseId])));
    return prevCache.get(key);
  };

  const save = () => touchDraft();
  const rerender = () => { renderEntries(); };

  function refreshDone() { refreshWorkout(w, store.workouts, byId); save(); rerender(); }

  function typeSheet(entry, s) {
    const sh = openSheet({ title: t('settype.title'), content: h('div', { class: 'list' },
      W.SET_TYPES.map((type) => h('button', { class: 'row', type: 'button', onclick: () => { W.setType(w, entry.id, s.idx, type); sh.close(); if (s.done) refreshDone(); else { save(); rerender(); } } },
        h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: t(`settype.${type}`) }), h('span', { class: 'row-sub', text: t(`settype.${type}.hint`) })),
        s.type === type ? icon('check') : null)),
      h('button', { class: 'row danger-row', type: 'button', onclick: () => { W.removeSet(w, entry.id, s.idx); sh.close(); refreshDone(); } }, h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: t('log.set.delete') })))) });
  }

  function entryMenu(entry, i) {
    const ex = byId[entry.exerciseId];
    const body = h('div');
    const sh = openSheet({ title: nameOf(ex), content: body });
    const act = (label, ic, fn, cls = '') => h('button', { class: `row ${cls}`, type: 'button', onclick: () => { sh.close(); fn(); } }, h('span', { class: 'row-icon' }, icon(ic)), h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: label })));
    const notes = h('textarea', { class: 'notes-input', rows: 3, placeholder: t('entry.notes'), 'aria-label': t('entry.notes') }, entry.notes ?? '');
    notes.addEventListener('input', () => { entry.notes = notes.value; save(); });
    notes.addEventListener('change', rerender);
    const linked = !!entry.supersetGroup;
    const restVal = h('span', { class: 'num rest-val', text: formatClock(entry.restSec) });
    const bump = (d) => { W.adjustRestSec(w, entry.id, d); restVal.textContent = formatClock(entry.restSec); save(); rerender(); };
    body.append(
      h('div', { class: 'ent-rest' }, h('span', { class: 'row-sub', text: t('entry.rest') }), restVal,
        h('button', { class: 'mini-btn', type: 'button', dir: 'ltr', onclick: () => bump(-15), 'aria-label': t('rest.minus') }, '−15'),
        h('button', { class: 'mini-btn', type: 'button', dir: 'ltr', onclick: () => bump(15), 'aria-label': t('rest.plus') }, '+15')),
      h('div', { class: 'list' },
        act(t('weight.sheet.title'), 'info', () => openWeightSheet(ex, rerender)),
        act(t('rename.title'), 'edit', () => openRenameSheet(ex, rerender)),
        act(t('entry.replace'), 'refresh', () => openExercisePicker({ title: t('pick.replace.title'), multi: false, onPick: ([ex2]) => { W.replaceExercise(w, entry.id, ex2); refreshDone(); } })),
        i > 0 ? act(t('entry.up'), 'chevron', () => { W.moveEntry(w, entry.id, -1); save(); rerender(); }) : null,
        i < w.entries.length - 1 ? act(t('entry.down'), 'chevron', () => { W.moveEntry(w, entry.id, 1); save(); rerender(); }) : null,
        linked ? act(t('entry.unsuperset'), 'close', () => { W.unlinkSuperset(w, entry.id); save(); rerender(); })
          : (i < w.entries.length - 1 ? act(t('entry.superset'), 'bolt', () => { W.linkSuperset(w, entry.id); save(); rerender(); }) : null),
        act(t('entry.remove'), 'trash', () => { W.removeEntry(w, entry.id); refreshDone(); }, 'danger-row')),
      h('div', { class: 'section-label', text: t('exnote.title') }), noteBox(ex, rerender),
      h('div', { class: 'section-label', text: t('entry.notes') }), notes);
  }

  /** The bar or handle picker: only the bars that fit this exercise. Picking one never deletes anything: records are kept per bar. */
  function barSheet(entry, ex) {
    const list = barsFor(ex);
    const cur = entryBar(entry, ex);
    const lang = getLanguage();
    const std = list.find((b) => b.std);
    const pick = (bar) => { W.setEntryBar(w, entry.id, ex, bar); sh.close(); refreshDone(); };
    const row = (label, bar) => h('button', { class: 'row', type: 'button', onclick: () => pick(bar) }, h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: label })), (cur ?? null) === (bar ?? null) ? icon('check') : null);
    const sh = openSheet({ title: t('bars.title'), content: h('div', { class: 'stack' },
      h('div', { class: 'list' },
        std ? row(t('bars.default', { name: barName(std.id, lang) }), null) : row(t('bars.std.none'), null),
        list.filter((b) => !b.std).map((b) => row(barName(b.id, lang), b.id))),
      h('p', { class: 'row-sub', text: t('bars.hint') })) });
  }
  const barChip = (entry, ex) => {
    if (!barsFor(ex).length) return null;
    const cur = entryBar(entry, ex);
    const std = barsFor(ex).find((b) => b.std);
    const name = cur ? barName(cur, getLanguage()) : std ? barName(std.id, getLanguage()) : t('bars.none');
    return h('button', { class: `chip chip-select bar-chip${cur ? ' on' : ''}`, type: 'button', 'aria-label': t('bars.aria', { name }), onclick: () => barSheet(entry, ex) }, `${t('bars.label')}: ${name}`);
  };

  function setRow(entry, ex, s, workingNo) {
    const L = layoutOf(ex);
    const p = prevOf(entry)[s.idx];
    const factor = handFactor(ex, getSettings().dumbbellTotal); // dumbbells: type both together, stored per hand
    const pb = plateBase(ex, baseOf(ex.id));
    const platesEl = h('div', { class: 'set-plates row-sub num', 'aria-live': 'polite' });
    const drawPlates = () => { const txt = factor === 2 ? (s.weight > 0 ? t('plates.hand', { n: formatKg(s.weight) }) : '') : platesText(s.weight, pb); platesEl.textContent = txt; platesEl.hidden = !txt; };
    drawPlates();
    const done = s.done;
    const typeBtn = h('button', { class: `set-num type-${s.type}`, type: 'button', 'aria-label': `${t('col.set')} ${s.idx + 1}: ${t(`settype.${s.type}`)}`, onclick: () => typeSheet(entry, s) }, s.type === 'normal' ? String(workingNo) : LETTER[s.type]);
    const setNum = (field, v) => { W.setField(w, entry.id, s.idx, field, v); if (field === 'reps' && L.minutes && s.reps != null) s.reps = Math.round(s.reps * 60); save(); };
    const pr = done && s.type !== 'warmup' ? (s.prAllTime ? 'fb.pr.all' : s.prWeekly ? 'fb.pr.week' : s.prFirst ? 'fb.pr.first' : null) : null; // the same records the feedback line names
    if (pr) { typeBtn.append(h('span', { class: 'pr-mark', 'aria-hidden': 'true' }, icon('trophy'))); typeBtn.setAttribute('aria-label', `${typeBtn.getAttribute('aria-label')}, ${t(pr)}`); }
    const cells = [typeBtn];
    const typedNow = shownKg(s.weight, factor);
    if (L.weight) cells.push(numInput({ value: typedNow == null ? '' : String(typedNow), placeholder: p && Number(p.weight) > 0 ? formatKg(shownKg(p.weight, factor)) : '', label: t(L.weightLabel), onInput: (v) => { const n = v === '' ? null : Number(String(v).replace(',', '.')); setNum('weight', n == null || !Number.isFinite(n) ? '' : String(storedKg(n, factor))); drawPlates(); }, onChange: () => s.done && refreshDone() }));
    cells.push(numInput({ value: repsShown(ex, s.reps), placeholder: p?.reps != null ? repsShown(ex, p.reps) : '', integer: !L.minutes, label: t(L.repsLabel), onInput: (v) => setNum('reps', v), onChange: () => s.done && refreshDone() }));
    if (!L.weight) cells.splice(1, 0, h('span'));
    const vBtn = h('button', { class: `set-v${done ? ' on' : ''}`, type: 'button', 'aria-pressed': String(done), 'aria-label': t('set.done'), onclick: () => toggle(entry, ex, s, p) }, icon('check'));
    const key = `${entry.id}:${s.idx}`;
    const row = h('div', { class: `set-row${done ? ' done' : ''}${L.weight ? '' : ' no-weight'}`, 'data-set': key }, cells, vBtn);
    const left = flash?.key === key ? flash.until - Date.now() : 0;
    const fb = done && left > 0 ? (s.type !== 'warmup' ? feedbackLine(ex, s) : h('div', { class: 'set-fb muted', text: t('fb.warmup') })) : null;
    if (fb) { fb.classList.add('flash'); setTimeout(() => fb.remove(), left); } // removed in place: a redraw would steal the focus from the next set's input
    // "last time" under an open set, like the best trackers (design round 5, OUR DESIGN): tap it to fill this set with it
    const prevTxt = !done && p && p.reps != null ? (L.weight && Number(p.weight) > 0 ? t('live.prev.kg', { kg: formatKg(shownKg(p.weight, factor)), reps: repsShown(ex, p.reps) }) : t('live.prev.reps', { reps: repsShown(ex, p.reps) })) : null;
    const prevBtn = prevTxt ? h('button', { class: 'set-prev', type: 'button', 'aria-label': t('live.prev.aria', { set: prevTxt }), onclick: () => {
      if (L.weight && Number(p.weight) > 0) W.setField(w, entry.id, s.idx, 'weight', String(p.weight));
      W.setField(w, entry.id, s.idx, 'reps', String(p.reps)); save(); haptic('light'); rerender();
    } }, h('span', { class: 'set-prev-k', text: t('live.prev') }), h('span', { class: 'num', dir: 'ltr', text: prevTxt })) : null;
    return h('div', { class: 'set-wrap' }, row, prevBtn, L.weight && (pb != null || factor === 2) ? platesEl : null, fb);
  }

  function toggle(entry, ex, s, p) {
    if (s.done) { reopenSet({ workout: w, entryId: entry.id, idx: s.idx, now: Date.now(), workouts: store.workouts, byId }); save(); rerender(); return; }
    // empty fields fall back to the previous performance (placeholders)
    const L = layoutOf(ex);
    if (s.reps == null && p?.reps != null) s.reps = p.reps;
    if (L.weight && s.weight == null && p?.weight != null) s.weight = p.weight;
    if (L.weight && s.weight == null && ex.type === 'bodyweight') s.weight = 0;
    if (!(s.reps > 0) || (L.weight && ex.type !== 'bodyweight' && !(s.weight > 0))) {
      // OUR DESIGN (23.12): a V on an empty set used to do nothing at all. Now it says what is missing and puts the cursor there.
      rerender(); showToast({ message: t('live.fillSet') });
      const box = [...document.querySelectorAll(`[data-set="${entry.id}:${s.idx}"] .set-input`)].find((i) => !i.value);
      box?.focus();
      return;
    }
    unlockAudio();
    const bw = bodyweightKg();
    completeSet({ workout: w, entryId: entry.id, idx: s.idx, now: Date.now(), bodyweightKg: bw, sex: store.profile.sex, workouts: store.workouts, byId });
    flash = { key: `${entry.id}:${s.idx}`, until: Date.now() + 1200 };
    haptic(s.prWeekly || s.prAllTime ? 'success' : 'light'); // a light tap for a set, a double one for a record (OUR DESIGN, 07.12)
    if (finished(entry) && (openId == null || openId === entry.id)) { // move on to the next exercise, after its feedback had its moment
      openId = entry.id;
      setTimeout(() => { if (openId === entry.id && finished(entry) && root.isConnected) { openId = null; rerender(); } }, 1250);
    }
    if (s.type !== 'warmup') floatXp(entry.id, s.idx, 10 + (s.prWeekly || s.prAllTime ? 25 : 0));
    if (entry.target?.find && s.type !== 'warmup' && s.weight > 0) for (const x of entry.sets) if (!x.done && x.weight == null) x.weight = s.weight; // first working set sets the weight for the rest
    const idx = w.entries.indexOf(entry);
    const next = w.entries[idx + 1];
    const midSuperset = entry.supersetGroup && next?.supersetGroup === entry.supersetGroup;
    if (!midSuperset) {
      const more = entry.sets.some((x) => !x.done);
      const nextEx = more ? ex : (next ? byId[next.exerciseId] : null);
      startRestTimer(entry.restSec, nextEx ? nameOf(nextEx) : '');
    }
    save(); rerender();
  }

  function feedbackLine(ex, s) {
    const fb = feedbackOf(s);
    const bits = [];
    if (ex.ranked && fb.rating > 0) bits.push(h('span', { class: 'fb-rating num', text: fb.division ? t('fb.rating.tier', { n: fb.rating, tier: t(`tier.${fb.tier}`), division: fb.division }) : t('fb.rating.gg', { n: fb.rating }) }));
    if (fb.pr.allTime) bits.push(h('span', { class: 'pr-badge pr-all', text: t('fb.pr.all') }));
    else if (fb.pr.weekly) bits.push(h('span', { class: 'pr-badge pr-week', text: t('fb.pr.week') }));
    else if (fb.pr.first) bits.push(h('span', { class: 'pr-badge pr-first', text: t('fb.pr.first') }));
    return h('div', { class: 'set-fb' }, bits);
  }

  function floatXp(entryId, idx, xp) {
    setTimeout(() => {
      const btn = [...document.querySelectorAll('.ent-card')][w.entries.findIndex((e) => e.id === entryId)]?.querySelectorAll('.set-v')[idx];
      if (!btn) return;
      const r = btn.getBoundingClientRect();
      const f = h('span', { class: 'xp-float num', 'aria-hidden': 'true', style: `left:${Math.round(r.left + r.width / 2)}px;top:${Math.round(r.top)}px`, text: `+${xp} XP` });
      document.body.append(f);
      setTimeout(() => f.remove(), 1100);
    }, 30);
  }

  function entryCard(entry, i) {
    const ex = byId[entry.exerciseId];
    const L = layoutOf(ex);
    const prevE = w.entries[i - 1], nextE = w.entries[i + 1];
    const inSS = !!entry.supersetGroup;
    const ssFirst = inSS && prevE?.supersetGroup !== entry.supersetGroup, ssLast = inSS && nextE?.supersetGroup !== entry.supersetGroup;
    let workingNo = 0;
    const rows = entry.sets.map((s) => { if (s.type !== 'warmup') workingNo++; return setRow(entry, ex, s, workingNo); });
    const working = entry.sets.filter((x) => x.type !== 'warmup');
    const allDone = working.length > 0 && working.every((x) => x.done);
    const wchip = weightChip(ex, rerender);
    const info = h('div', { class: 'target-line' },
      wchip,
      barChip(entry, ex),
      entry.target ? h('span', { class: 'chip', text: t('target.reps', { min: entry.target.repsMin, max: entry.target.repsMax }) }) : null,
      entry.target?.action ? h('span', { class: `chip target-${entry.target.action}`, text: t(`target.${entry.target.action}`) }) : null,
      h('button', { class: 'chip chip-select rest-chip', type: 'button', 'aria-label': t('entry.rest'), onclick: () => entryMenu(entry, i) }, `${t('entry.rest')} ${formatClock(entry.restSec)}`));
    return h('section', { class: `card ent-card entry open${inSS ? ' ss' : ''}${ssFirst ? ' ss-first' : ''}${ssLast ? ' ss-last' : ''}${allDone ? ' all-done done' : ''}` },
      ssFirst ? h('div', { class: 'ss-label', text: t('superset.label') }) : null,
      h('header', { class: 'ent-head' },
        exThumb(ex, 48),
        h('a', { class: 'ent-name', href: `#/exercise/${ex.id}` }, nameOf(ex)),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('entry.menu'), onclick: () => entryMenu(entry, i) }, icon('more'))),
      info,
      noteOf(ex.id) ? h('p', { class: 'ent-pnote', text: noteOf(ex.id) }) : null,
      entry.notes ? h('p', { class: 'ent-notes', text: entry.notes }) : null,
      h('div', { class: `set-head${L.weight ? '' : ' no-weight'}` },
        h('span', { text: t('col.set') }), L.weight ? h('span', { text: t(L.weightLabel) }) : h('span'), h('span', { text: t(L.repsLabel) }), h('span')),
      rows,
      h('button', { class: 'btn btn-ghost btn-block add-set', type: 'button', onclick: () => { if (!W.addSet(w, entry.id)) { showToast({ message: t('live.maxSets') }); return; } save(); rerender(); } }, icon('check'), t('live.addSet')));
  }

  /** A folded exercise: ✓ (or its place) · name · sets. Tap to open it. */
  function entryRow(entry, i) {
    const ex = byId[entry.exerciseId];
    const done = finished(entry);
    const n = entry.sets.filter((x) => x.type !== 'warmup').length;
    const doneSets = entry.sets.filter((x) => x.type !== 'warmup' && x.done).length;
    const prevE = w.entries[i - 1], nextE = w.entries[i + 1], inSS = !!entry.supersetGroup; // a folded superset keeps its mark
    const ssFirst = inSS && prevE?.supersetGroup !== entry.supersetGroup, ssLast = inSS && nextE?.supersetGroup !== entry.supersetGroup;
    return h('section', { class: `card ent-card entry ${done ? 'done' : 'next'}${inSS ? ' ss' : ''}${ssFirst ? ' ss-first' : ''}${ssLast ? ' ss-last' : ''}` },
      ssFirst ? h('div', { class: 'ss-label', text: t('superset.label') }) : null,
      h('button', { class: 'ent-row', type: 'button', onclick: () => { openId = entry.id; rerender(); } },
        h('span', { class: 'ent-row-mark', 'aria-hidden': 'true' }, done ? icon('check') : h('span', { class: 'num', text: String(i + 1) })),
        h('span', { class: 'ent-row-name', text: nameOf(ex) }),
        h('span', { class: 'row-sub num', text: done ? t('common.sets', { n }) : `${doneSets}/${n}` })));
  }

  function renderEntries() {
    const y = window.scrollY;
    const doneN = w.entries.filter(finished).length;
    progress.setAttribute('aria-valuemax', String(w.entries.length)); progress.setAttribute('aria-valuenow', String(doneN));
    progress.setAttribute('aria-label', w.entries.length ? t('live.progress', { done: doneN, total: w.entries.length }) : '');
    barFill.style.width = `${w.entries.length ? (doneN / w.entries.length) * 100 : 0}%`;
    if (openId && !w.entries.some((e) => e.id === openId)) openId = null;
    const open = w.entries.find((e) => e.id === openId) ?? w.entries.find((e) => !finished(e));
    const isOpen = (e) => !!open && (e.id === open.id || (!!open.supersetGroup && e.supersetGroup === open.supersetGroup)); // a superset opens together
    entriesBox.replaceChildren(...(w.entries.length ? w.entries.map((e, i) => (isOpen(e) ? entryCard(e, i) : entryRow(e, i))) : [emptyState({ icon: 'workout', title: t('live.empty.title'), body: t('live.empty.body') })]));
    window.scrollTo(0, y);
  }

  const nameInput = h('input', { class: 'live-name', type: 'text', maxlength: 60, placeholder: t('live.namePlaceholder'), 'aria-label': t('live.namePlaceholder'), value: w.name });
  nameInput.addEventListener('input', () => { w.name = nameInput.value; save(); });
  const tick = () => { elapsed.textContent = formatDuration(Math.max(0, Math.round((Date.now() - w.startedMs) / 1000))); };
  tick();
  const iv = setInterval(tick, 1000);
  const notes = h('textarea', { class: 'notes-input', rows: 3, placeholder: t('live.notes'), 'aria-label': t('live.notes') }, w.notes ?? '');
  notes.addEventListener('input', () => { w.notes = notes.value; save(); });

  const moreSheet = () => openSheet({ title: t('live.more'), content: h('div', { class: 'stack' },
    h('div', { class: 'field' }, h('label', { text: t('live.namePlaceholder') }), h('div', { class: 'field-box' }, nameInput)), notes) });
  const finishBtn = button({ label: t('live.finish'), onClick: () => openFinishSheet() });
  finishBtn.classList.add('btn-finish');
  root.append(
    h('header', { class: 'live-head' },
      h('div', { class: 'live-clockbox', 'aria-label': t('live.elapsed') }, elapsed),
      h('button', { class: 'icon-btn live-more', type: 'button', 'aria-label': t('live.more'), onclick: moreSheet }, icon('more')),
      finishBtn,
      progress),
    entriesBox,
    h('div', { class: 'stack live-actions' },
      button({ label: t('live.addExercise'), variant: 'secondary', icon: 'workout', block: true, onClick: () => openExercisePicker({ title: t('pick.title'), onPick: (list) => { const added = list.filter((ex) => W.addEntry(w, ex)).length; if (added < list.length) showToast({ message: t('live.maxExercises') }); if (added) openId = w.entries[w.entries.length - added].id; save(); rerender(); } }) })),
    h('div', { class: 'live-bottom-space' }));
  root._dispose = () => { clearInterval(iv); };
  renderEntries();
  return root;
}
