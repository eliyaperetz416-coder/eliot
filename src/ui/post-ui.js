// Finishing a workout: summary sheet -> post -> result screen -> rank-up reveal.
import { haptic } from './feel.js';
import { h } from './dom.js';
import { celebrate } from './celebrations.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import * as W from '../core/workout.mjs';
import { postWorkout, rankIndex, ratingDelta } from '../core/post.mjs';
import { filledOpenSets, completeFilled } from '../core/live.mjs';
import { applyPost } from '../core/gamestate.mjs';
import { rewardsCard } from './game-ui.js';
import { shows } from './game-parts.js';
import { stretchCard } from './stretch.js';
import { tierFor } from '../core/ranks.mjs';
import { button, emptyState, openSheet, backLink } from './components.js';
import { data } from './data.js';
import { announceGoals } from './goals.js';
import { store, commitPost, clearDraft, bodyweightKg, saveRoutine, saveMakeup } from './store.js';
import { getSettings } from './storage.js';
import { crew, syncStats, sendMessage } from './crew-state.js';
import { showToast } from './components.js';
import { bumpAllPlannedWeights, syncRoutineBars, missedEntries } from '../core/routines.mjs';
import { skipRest } from './rest-timer.js';
import { keepAwake } from './wakelock.js';
import { emblem } from './emblem.js';
import { rankCard } from './rank-card.js';
import { barLabel } from './bar-picker.js';
import { compareVolume } from '../core/compare.mjs';
import { formatDuration, formatNum, formatKg } from './format.js';

let lastResult = null;
const nameOf = (ex) => (ex ? (getLanguage() === 'he' ? ex.nameHe : ex.nameEn) : t('exercise.unknown')); // a deleted custom exercise must not break a list
const reducedMotion = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;

function statTile(label, value) { return h('div', { class: 'stat' }, h('span', { class: 'stat-v display num', text: value }), h('span', { class: 'stat-l', text: label })); }

/** A workout started from a saved workout: raise its planned weights where you lifted more (setting can switch it off). */
async function updateSavedWorkout(workout) {
  if (getSettings().autoRoutineWeight === false) return null;
  // the weight follows the exercise: every saved workout that plans a lower weight for it is raised, not only the one you started from.
  // A saved exercise with a bar of its own is only raised by a lift with that bar (the match is in bumpPlannedWeights).
  const done = bumpAllPlannedWeights(store.routines, workout).map((d) => ({ routine: d.routine, changes: d.changes, barChanges: [] }));
  // the bar you finished with is saved in the saved workout you started from (OUR DESIGN, 23.12)
  const started = workout.routineId ? store.routines.find((x) => x.id === workout.routineId) : null;
  const barChanges = started ? syncRoutineBars(started, workout, data().byId) : [];
  if (barChanges.length) {
    const hit = done.find((d) => d.routine === started);
    if (hit) hit.barChanges = barChanges; else done.push({ routine: started, changes: [], barChanges });
  }
  if (!done.length) return null;
  for (const d of done) await saveRoutine(d.routine);
  return done.map((d) => ({ name: d.routine.name, changes: d.changes, barChanges: d.barChanges }));
}

export function openFinishSheet() {
  const w = store.draft;
  const byId = data().byId;
  const s = W.stats(w, byId, Date.now());
  const done = w.entries.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0);
  const total = w.entries.reduce((n, e) => n + e.sets.length, 0);
  const body = h('div', { class: 'stack' });
  const sh = openSheet({ title: t('fin.title'), content: body });
  body.append(h('div', { class: 'stats-grid' },
    statTile(t('fin.duration'), formatDuration(s.durationSec)), statTile(t('fin.sets'), String(s.workingSets)),
    statTile(t('fin.volume'), `${formatNum(s.volume, 0)} ${t('unit.kg')}`), statTile(t('fin.prs'), String(s.prs))));
  const open = filledOpenSets(w, byId).length;
  const post = async (btn, markFilled) => {
    btn.disabled = true;
    if (markFilled) completeFilled({ workout: w, now: Date.now(), bodyweightKg: bodyweightKg(), sex: store.profile.sex, workouts: store.workouts, byId });
    const now = Date.now();
    const missed = w.entries.some((e) => e.sets.some((x) => x.done)) ? missedEntries(w) : [];
    const result = postWorkout({ draft: w, workouts: store.workouts, now, byId, sex: store.profile.sex });
    const after = result.summary.overallAfter;
    const g = applyPost({ game: store.game, workout: result.workout, workouts: result.workouts, byId, now, overallRankIndex: after.pending ? -1 : rankIndex(after.rating), customCount: store.custom.length, plansCount: store.plans.length, achievements: data().achievements, pool: data().quests });
    await commitPost(result, g.game);
    announceGoals(); // a goal this workout reached: a toast (OUR DESIGN, 21.12)
    if (missed.length) await saveMakeup({ name: w.name || '', entries: missed, createdMs: now });
    syncStats(true);
    lastResult = { ...result, game: g.game, rewards: g.rewards, routineUpdate: await updateSavedWorkout(result.workout) };
    skipRest(); keepAwake(false);
    sh.close();
    location.hash = '#/result';
  };
  if (open) {
    body.append(h('p', { class: 'row-sub', text: t('fin.filled', { n: open }) }),
      button({ label: t('fin.markFilled', { n: open }), block: true, onClick: (e) => post(e.currentTarget, true) }));
  } else if (done === 0) body.append(h('p', { text: t('fin.empty') }));
  if (done > 0) {
    if (total - done - open > 0) body.append(h('p', { class: 'row-sub', text: t('fin.unfinished', { n: total - done - open }) }));
    if (!open) body.append(button({ label: t('fin.post'), block: true, onClick: (e) => post(e.currentTarget, false) }));
    else body.append(button({ label: t('fin.postDoneOnly'), variant: 'secondary', block: true, onClick: (e) => post(e.currentTarget, false) }));
  }
  body.append(
    button({ label: t('fin.keep'), variant: 'secondary', block: true, onClick: () => sh.close() }),
    button({ label: t('fin.discard'), variant: 'danger', block: true, onClick: () => {
      sh.close();
      const c = h('div', { class: 'stack' }, h('p', { text: t('fin.discard.confirm') }),
        button({ label: t('fin.discard'), variant: 'danger', block: true, onClick: async () => { c2.close(); skipRest(); keepAwake(false); await clearDraft(); location.hash = '#/workout'; } }),
        button({ label: t('common.cancel'), variant: 'secondary', block: true, onClick: () => c2.close() }));
      const c2 = openSheet({ title: t('fin.discard'), content: c });
    } }));
}

/** The rank-up screen. `preview` = a celebration id from the shop: a look at it on your current rank, with nothing counted. */
export function openRankUp({ change, before, after, preview = null }) {
  const to = change.to;
  const first = change.kind === 'first';
  const em = emblem({ tier: to.tier, divisionIndex: to.divisionIndex ?? 0, size: 200, label: t(`tier.${to.tier}`) });
  em.classList.add('reveal');
  if (!preview) haptic('success');
  const num = h('div', { class: 'ru-num display num', text: formatNum(first ? 0 : before) });
  const close = () => { ov.remove(); document.getElementById('app').inert = false; };
  const ov = h('div', { class: 'rankup', role: 'dialog', 'aria-modal': 'true', 'aria-label': first ? t('ru.first') : t('ru.up') },
    h('div', { class: 'ru-rays', 'aria-hidden': 'true' }),
    h('div', { class: 'ru-body' },
      h('div', { class: 'ru-kicker display', text: preview ? t('shop.look') : first ? t('ru.first') : t('ru.up') }),
      h('div', { class: 'ru-emblem' }, em),
      h('div', { class: 'ru-tier display', text: to.tier === 'greekgod' ? t('tier.greekgod') : `${t(`tier.${to.tier}`)} ${to.division}` }),
      num,
      button({ label: t('ru.continue'), block: true, onClick: close })));
  if (store.game.inventory.equipped.effect === 'fx_dust' && !reducedMotion()) for (let i = 0; i < 36; i++) ov.append(h('span', { class: 'dust', style: `left:${Math.round(Math.random() * 100)}%;animation-delay:${(Math.random() * 2).toFixed(2)}s;animation-duration:${(2 + Math.random() * 2).toFixed(2)}s` }));
  celebrate(ov, preview ?? undefined);
  document.getElementById('overlay-root').append(ov);
  document.getElementById('app').inert = true;
  ov.querySelector('button').focus();
  // count-up
  const target = after, start = first ? 0 : before, dur = reducedMotion() ? 0 : 1300;
  if (!dur) { num.textContent = formatNum(target, 0); return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    num.textContent = formatNum(Math.round(start + (target - start) * e), 0);
    if (k < 1 && ov.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** "You lifted the weight of an adult elephant": a fun picture for the total volume. null for tiny totals. */
export function compareCard(volume) {
  const c = compareVolume(volume);
  if (!c) return null;
  return h('section', { class: 'card compare-card' },
    h('div', { class: 'compare-pic', 'aria-hidden': 'true', text: c.item.icon }),
    h('div', { class: 'compare-text' },
      h('div', { class: 'compare-lead', text: t('cmp.lead', { kg: formatNum(volume, 0) }) }),
      h('div', { class: 'compare-name' }, t(`cmp.${c.item.id}`), c.ratio >= 1.5 ? h('span', { class: 'compare-times num', dir: 'ltr', text: ` ×${c.ratio}` }) : null),
      c.next ? h('div', { class: 'row-sub', text: t('cmp.next', { kg: formatNum(c.remaining, 0), name: t(`cmp.${c.next.id}`) }) }) : null));
}

/** The rating change, big, on top (OUR DESIGN, redesign): "+12", or your first rating. Nothing while the rank is still pending. */
function deltaBlock(s) {
  const d = ratingDelta(s.overallBefore, s.overallAfter);
  if (!d) return null;
  const fmt = (v) => (d.kind === 'first' ? formatNum(v, 0) : `${d.n > 0 ? '+' : '−'}${formatNum(Math.abs(v), 0)}`);
  const num = h('span', { class: 'result-delta-n num', dir: 'ltr', text: fmt(d.n) });
  countUp(num, d.n, fmt, 900);
  return h('div', { class: 'result-delta' }, num, h('span', { class: 'result-delta-l', text: t(d.kind === 'first' ? 'res.delta.first' : 'res.delta') }));
}
/** Counts a number up from 0 to `to` when it appears (OUR DESIGN, design round 6). `el` is the number itself or a stat tile
 *  (then its .stat-v). The final text is set first, so a screen reader and a test read the real value; reduced motion and
 *  automated runs skip the count. */
function countUp(el, to, fmt, dur = 800) {
  const target = el.classList?.contains('stat') ? el.querySelector('.stat-v') : el;
  const still = navigator.webdriver || document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still || !Number.isFinite(to) || to === 0) return el;
  const final = target.textContent; target.setAttribute('aria-label', final);
  const start = performance.now() + 250;
  const step = (now) => {
    const k = Math.max(0, Math.min(1, (now - start) / dur)), e = 1 - (1 - k) ** 3;
    target.textContent = k >= 1 ? final : fmt(Math.round(to * e));
    if (k < 1) requestAnimationFrame(step);
  };
  target.textContent = fmt(0);
  requestAnimationFrame(step);
  return el;
}

function prList(s, byId) {
  if (!s.prs.length) return [];
  return [h('div', { class: 'section-label', text: t('res.prs') }),
    h('div', { class: 'list result-prs' }, s.prs.map((p) => h('div', { class: 'row' }, h('span', { class: 'row-icon pr-trophy' }, icon('trophy')), h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: nameOf(byId[p.exerciseId]) })),
      h('span', { class: `pr-badge pr-${p.kind === 'allTime' ? 'all' : p.kind === 'weekly' ? 'week' : 'first'}`, text: t(p.kind === 'allTime' ? 'fb.pr.all' : p.kind === 'weekly' ? 'fb.pr.week' : 'fb.pr.first') }))))];
}

export function resultScreen() {
  const r = lastResult;
  const byId = data().byId;
  // OUR DESIGN (23.12): the result lives in memory only. After a reload there is nothing to show, but the workout was saved: go to the history instead of an empty page.
  if (!r && store.workouts.length) { setTimeout(() => { if (location.hash === '#/result') location.replace('#/history'); }, 0); return h('main', { class: 'screen' }); }
  if (!r) return h('main', { class: 'screen' }, emptyState({ icon: 'workout', title: t('res.none'), body: '' }), button({ label: t('res.done'), block: true, onClick: () => { location.hash = '#/workout'; } }));
  const { summary: s } = r;
  // Design round 6 (OUR DESIGN, Elia: "a summary with numbers that count up and the records stand out"): one lit card on
  // top with a tick that draws itself, the rating change and the four numbers, all counting up from zero; the records follow.
  const up = (el, to, fmt) => countUp(el, to, fmt);
  const kids = [
    backLink('#/workout', t('workout.title')),
    h('section', { class: 'result-hero' },
      h('span', { class: 'result-tick', 'aria-hidden': 'true' }, icon('check')),
      h('h1', { class: 'result-title', text: t('res.title') }),
      deltaBlock(s),
      h('div', { class: 'stats-grid result-stats' },
        statTile(t('fin.duration'), formatDuration(s.stats.durationSec)),
        up(statTile(t('fin.sets'), String(s.stats.workingSets)), s.stats.workingSets, String),
        up(statTile(t('fin.volume'), `${formatNum(s.stats.volume, 0)} ${t('unit.kg')}`), s.stats.volume, (n) => `${formatNum(n, 0)} ${t('unit.kg')}`),
        up(statTile(t('fin.prs'), String(s.stats.prs)), s.stats.prs, String))),
    ...prList(s, byId),
    compareCard(s.stats.volume),
    shows('Level') || shows('Drachmas') ? h('div', { class: 'section-label', text: t('rewards.title') }) : null,
    shows('Level') || shows('Drachmas') ? rewardsCard(r.rewards, r.game) : null,
    stretchCard(r.workout),
    h('div', { class: 'section-label', text: t('res.overall') }),
    rankCard(s.overallAfter, { title: false }),
  ];
  if (s.overallAfter.pending) kids.push(h('p', { class: 'row-sub', text: t('rank.pending', { n: s.overallAfter.remaining }) }));
  if (r.routineUpdate) {
    kids.push(h('div', { class: 'section-label', text: t('res.routine.title') }),
      ...r.routineUpdate.map((u) => h('section', { class: 'card card-accent routine-update' }, h('p', { text: t('res.routine.sub', { name: u.name || t('routines.untitled') }) }),
        h('div', { class: 'list', style: 'margin-block-start:8px' }, u.changes.map((c) => h('div', { class: 'row' }, h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: nameOf(byId[c.exerciseId]) })),
          h('bdi', { class: 'num', text: `${formatKg(c.from)} → ${formatKg(c.to)} ${t('unit.kg')}` })))),
        u.barChanges?.length ? h('div', { class: 'list', style: 'margin-block-start:8px' }, u.barChanges.map((c) => h('div', { class: 'row' }, h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: nameOf(byId[c.exerciseId]) })),
          h('span', { class: 'row-sub', text: t('res.routine.bar', { name: barLabel(byId[c.exerciseId], c.to) }) })))) : null)));
  }
  if (s.ratingChanges.length) {
    kids.push(h('div', { class: 'section-label', text: t('res.ratings') }),
      h('div', { class: 'list' }, s.ratingChanges.map((c) => {
        const tr = tierFor(c.after);
        return h('div', { class: 'row' }, h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: nameOf(byId[c.exerciseId]) }),
          h('span', { class: 'row-sub' }, h('bdi', { class: 'num', text: `${c.before ? formatNum(c.before, 0) : '–'} → ${formatNum(c.after, 0)} · ${t(`tier.${tr.tier}`)}${tr.division ? ` ${tr.division}` : ''}` }))), icon('bolt', 'up-icon'));
      })));
  }
  if (crew.local) {
    kids.push(h('div', { class: 'stack', style: 'padding-block-start:16px' }, button({ label: t('crew.share.workout'), icon: 'share', variant: 'secondary', block: true, onClick: async (e) => {
      e.currentTarget.disabled = true;
      try { await sendMessage('status', t('crew.status.done', { sets: s.stats.workingSets, volume: formatNum(s.stats.volume, 0) })); showToast({ message: t('crew.shared') }); } catch { e.currentTarget.disabled = false; showToast({ message: t('crew.err.generic') }); }
    } })));
  }
  kids.push(h('div', { class: 'stack', style: 'padding-block-start:16px' }, button({ label: t('res.done'), block: true, onClick: () => { location.hash = '#/workout'; } })));
  const root = h('main', { class: 'screen' }, kids);
  if (s.rankChange && !r.shown) {
    r.shown = true;
    setTimeout(() => openRankUp({ change: s.rankChange, before: s.overallBefore.rating, after: s.overallAfter.rating }), 350);
  }
  return root;
}
