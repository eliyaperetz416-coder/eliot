import { h } from './dom.js';
import { countTo } from './feel.js';
import { icon } from './icons.js';
import { flameClass } from './celebrations.js';
import { t, getLanguage } from '../core/i18n.mjs';
import * as W from '../core/workout.mjs';
import { button } from './components.js';
import { data } from './data.js';
import { store, setDraft, todayKey } from './store.js';
import { openExercisePicker } from './picker.js';
import { formatNum, formatKg, formatDate } from './format.js';
import { keepAwake } from './wakelock.js';
import { unlockAudio } from './rest-timer.js';
import { openChooseWorkout, startFromRoutine, startFromPlanDay, activePlan, starterWorkout, startStarter } from './routines.js';
import { nextPlanDay } from '../core/generator.mjs';
import { planDayLabel } from './plan-names.js';
import { planFor, dayDone, nextScheduledWorkout, workoutSize } from '../core/schedule.mjs';
import { byDay, weekKeys } from '../core/calendar.mjs';
import { view } from '../core/streak.mjs';
import { levelFromXp } from '../core/game.mjs';
import { questBoard } from '../core/quests.mjs';
import { tierFor, rankLadder, TIER_COLORS } from '../core/ranks.mjs';
import { getSettings } from './storage.js';
import { emblem } from './emblem.js';
import { workoutMinutes } from './estimate.js';
import { shownOverall } from './store.js';
import { openBellSheet, openQuestsSheet, bellCount } from './today-sheets.js';

const nameOf = (ex) => (ex ? (getLanguage() === 'he' ? ex.nameHe : ex.nameEn) : t('exercise.unknown')); // a deleted custom exercise must not break a list

export function startWorkout({ repeat } = {}) {
  unlockAudio();
  const w = repeat ? W.repeatWorkout(repeat) : W.newWorkout();
  setDraft(w);
  keepAwake(true);
  if (location.hash === '#/workout') window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = '#/workout';
  if (!repeat) setTimeout(() => openExercisePicker({ title: t('pick.title'), onPick: (list) => { list.forEach((ex) => W.addEntry(w, ex)); setDraft(w); window.dispatchEvent(new HashChangeEvent('hashchange')); } }), 250);
}

/** What the big card offers: the nearest workout you planned this week, else the next day of the plan, else the saved workout you used last, else a free workout. */
function nextUp() {
  const byId = data().byId;
  const count = (entries) => { const s = workoutSize(entries); return s ? { ...s, minutes: workoutMinutes(entries) ?? s.minutes } : {}; };
  const plan = activePlan();
  const day = plan ? nextPlanDay(plan) : null;
  const today = todayKey();
  const todays = store.workouts.filter((w) => w.dateKey === today);
  const doneToday = (e) => (e.ref === 'free' ? todays.length > 0 : e.ref === 'plan' ? todays.some((w) => w.planDayId) : todays.some((w) => w.routineId === e.ref));
  const sched = nextScheduledWorkout(store.schedule, today, { doneToday, usable: (e) => (e.ref === 'plan' ? !!(plan && day) : e.ref === 'free' || store.routines.some((r) => r.id === e.ref && r.entries.length)) });
  if (sched) {
    const when = { when: sched.offset === 0 ? t('home.sched.today') : sched.offset === 1 ? t('home.sched.tomorrow') : t('home.sched.on', { day: new Intl.DateTimeFormat(getLanguage() === 'he' ? 'he-IL' : 'en-GB', { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(+sched.dateKey.slice(0, 4), +sched.dateKey.slice(5, 7) - 1, +sched.dateKey.slice(8, 10))) }) };
    if (sched.entry.ref === 'free') return { kind: 'free', scheduled: true, ...when, title: t('home.free'), sub: t('home.free.sub'), start: openChooseWorkout };
    if (sched.entry.ref === 'plan') return { kind: 'plan', scheduled: true, ...when, title: planDayLabel(plan, day), sub: t('choose.plan.sub', { week: day.week, day: day.day }), ...count(day.entries), ids: day.entries.map((e) => e.exerciseId), image: byId[day.entries[0]?.exerciseId]?.image, start: () => startFromPlanDay(plan, day) };
    const sr = store.routines.find((x) => x.id === sched.entry.ref);
    return { kind: 'routine', scheduled: true, ...when, title: sr.name || t('routines.untitled'), sub: t('home.saved'), ...count(sr.entries), ids: sr.entries.map((e) => e.exerciseId), image: byId[sr.entries[0]?.exerciseId]?.image, start: () => startFromRoutine(sr) };
  }
  if (plan && day) return { kind: 'plan', title: planDayLabel(plan, day), sub: t('choose.plan.sub', { week: day.week, day: day.day }), ...count(day.entries), ids: day.entries.map((e) => e.exerciseId), image: byId[day.entries[0]?.exerciseId]?.image, start: () => startFromPlanDay(plan, day) };
  const lastW = [...store.workouts].reverse().find((w) => w.routineId && store.routines.some((r) => r.id === w.routineId));
  const r = (lastW && store.routines.find((x) => x.id === lastW.routineId)) ?? store.routines[store.routines.length - 1];
  if (r && r.entries.length) return { kind: 'routine', title: r.name || t('routines.untitled'), sub: t('home.saved'), ...count(r.entries), ids: r.entries.map((e) => e.exerciseId), image: byId[r.entries[0]?.exerciseId]?.image, start: () => startFromRoutine(r) };
  if (!store.workouts.length) { // never trained here: a ready beginner workout, one tap to start (design round 2)
    const st = starterWorkout();
    if (st.entries.length) return { kind: 'starter', title: st.name, sub: t('today.starter.sub'), ...count(st.entries), image: byId[st.entries[0].exerciseId]?.image, names: st.entries.map((e) => byId[e.exerciseId]).map((ex) => (getLanguage() === 'he' ? ex.nameHe : ex.nameEn)), start: startStarter };
  }
  return { kind: 'free', title: t('home.free'), sub: t('home.free.sub'), start: openChooseWorkout };
}

/** "What you lifted last time" (design round 3, OUR DESIGN, after feedback): the heaviest working set of an exercise the last
 *  time it was done, as "Bench press 100 kg × 5", or null when it was never done. */
const exName = (ex) => (getLanguage() === 'he' ? ex.nameHe : ex.nameEn);
function topSetText(ex, sets) {
  sets = sets.filter((x) => x.type !== 'warmup' && x.reps > 0);
  if (!ex || !sets.length) return null;
  const top = sets.reduce((a, b) => ((b.weight ?? 0) > (a.weight ?? 0) ? b : a));
  return top.weight > 0 ? t('today.lastSet', { name: exName(ex), kg: formatKg(top.weight), reps: top.reps }) : t('today.lastReps', { name: exName(ex), reps: top.reps });
}
const lastSetLine = (exId) => topSetText(data().byId[exId], W.previousPerformance(store.workouts, exId));
/** For a veteran with nothing planned: the last workout, its date, its best sets and a link to the history. */
function lastWorkoutCard() {
  const w = [...store.workouts].filter((x) => x.endedMs && !x.wod).sort((a, b) => b.startedMs - a.startedMs)[0];
  if (!w) return null;
  const lines = w.entries.slice(0, 3).map((e) => lastSetLineOf(w, e)).filter(Boolean);
  return h('a', { class: 'card today-last', href: `#/history/${w.id}` },
    h('span', { class: 'today-last-head' }, h('span', { class: 'today-next-when', text: t('today.last') }), icon('chevron', 'chev')),
    h('span', { class: 'today-next-title', text: w.name || formatDate(w.startedMs, { weekday: 'long', day: 'numeric', month: 'long' }) }),
    lines.length ? h('ul', { class: 'today-last-list' }, lines.map((l) => h('li', { class: 'num', text: l }))) : null);
}
const lastSetLineOf = (w, e) => topSetText(data().byId[e.exerciseId], e.sets.filter((x) => x.done));

const dayLabel = (k, style) => new Intl.DateTimeFormat(getLanguage() === 'he' ? 'he-IL' : 'en-GB', { weekday: style, timeZone: 'UTC' }).format(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)));

/** Greeting by the hour, today's date, the level ring and the bell; under them three tiles: streak, drachmas and the
 *  weekly goal (OUR DESIGN, design round 07.12: a home with real content instead of a lone crest). */
function greeting() {
  const hr = new Date().getHours();
  const part = hr < 5 ? 'night' : hr < 12 ? 'morning' : hr < 17 ? 'noon' : hr < 22 ? 'evening' : 'night';
  const name = (store.profile?.name || '').trim().split(/\s+/)[0];
  return name ? t(`today.hello.${part}`, { name }) : t(`today.hello.${part}.plain`);
}
const dateLine = () => new Intl.DateTimeFormat(getLanguage() === 'he' ? 'he-IL' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

function topBar() {
  const g = store.game, lv = levelFromXp(g.xp), sv = view(g.streak, todayKey());
  const news = bellCount();
  const goal = getSettings().weeklyGoal ?? 3;
  const days = byDay(store.workouts);
  const done = weekKeys(todayKey(), getLanguage() === 'he' ? 0 : 1).filter((k) => days.has(k) || dayDone(store.schedule, k)).length;
  const tile = (attrs, ic, value, label, extra = null) => h('a', { class: 'today-stat', ...attrs }, h('span', { class: 'today-stat-top' }, icon(...ic), value), h('span', { class: 'today-stat-label', text: label }), extra);
  return h('header', { class: 'today-top' },
    h('div', { class: 'today-hello' },
      h('div', { class: 'today-hello-text' }, h('p', { class: 'today-greet', text: greeting() }), h('p', { class: 'today-date', text: dateLine() })),
      h('button', { class: 'icon-btn today-bell', type: 'button', 'aria-label': news ? t('today.bell.n', { n: news }) : t('today.bell'), onclick: () => openBellSheet() },
        icon('bell'), news ? h('i', { class: 'bell-dot', 'aria-hidden': 'true' }) : null),
      h('a', { class: 'today-level', href: '#/achievements', 'aria-label': t('today.level.aria', { n: lv.level, into: formatNum(lv.into, 0), need: formatNum(lv.need, 0) }) },
        h('span', { class: 'today-ring', style: `--p:${Math.round(lv.progress * 100)}%` }, h('b', { class: 'display num', text: String(lv.level) })))),
    h('div', { class: 'today-tiles' },
      tile({ href: '#/calendar', 'aria-label': t('today.streak.aria', { days: t('game.streakDays', { n: sv.current }) }) }, ['flame', flameClass()], countTo('streak', h('span', { class: 'display num' }), sv.current), t('today.streak')),
      tile({ href: '#/shop', 'aria-label': t('today.drachmas.aria', { n: formatNum(g.drachmas, 0) }) }, ['coin'], countTo('drachmas', h('span', { class: 'display num' }), g.drachmas, (n) => formatNum(n, 0)), t('today.drachmas')),
      h('a', { class: 'today-goal', href: '#/schedule', 'aria-label': t('today.goal.aria', { done, goal }) },
        h('span', { class: 'today-stat-top' }, icon('calendar'), h('span', { class: 'display num', text: `${Math.min(done, goal)}/${goal}` })),
        h('span', { class: 'today-stat-label', text: t('today.goal') }),
        h('span', { class: 'today-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.min(100, Math.round((done / goal) * 100))}%` })))),
    // the game words in plain language while they are new (first 3 workouts; design round 3 after feedback: a beginner did not know them)
    store.workouts.length < 3 ? h('p', { class: 'today-glossary', text: t('today.glossary') }) : null);
}

/** The rank card: the crest, the tier in Cinzel, your points, a bar to the next division and how many points are left. */
function crestBlock() {
  const o = shownOverall();
  const tr = o.pending ? null : tierFor(o.rating);
  const gg = tr?.tier === 'greekgod';
  const name = !tr ? t('rank.unranked') : gg ? t(`tier.${tr.tier}`) : `${t(`tier.${tr.tier}`)} ${tr.division}`;
  const pct = !tr ? Math.round(((3 - (o.remaining ?? 3)) / 3) * 100) : gg ? 100 : tr.lp;
  const lad = tr ? rankLadder(o.rating) : null;
  const nextTr = lad?.toNextDivision != null ? tierFor(o.rating + lad.toNextDivision) : null;
  const nextName = nextTr ? (nextTr.tier === 'greekgod' ? t('tier.greekgod') : `${t(`tier.${nextTr.tier}`)} ${nextTr.division}`) : null;
  const sub = !tr ? t('rank.pending', { n: o.remaining }) : nextName ? t('today.toNext', { n: formatNum(lad.toNextDivision, 0), tier: nextName }) : t('today.top');
  return h('a', { class: `today-hero${tr ? '' : ' unranked'}`, href: '#/ranks', style: tr ? `--tier:${TIER_COLORS[tr.tier]}` : '', 'aria-label': `${name}. ${sub}` },
    h('div', { class: 'today-crest', 'aria-hidden': 'true' }, emblem({ tier: tr?.tier ?? 'unranked', divisionIndex: tr?.divisionIndex ?? 0, size: 104, label: name })),
    h('div', { class: 'today-rank', 'aria-hidden': 'true' },
      h('span', { class: 'today-rank-kicker', text: t('today.rank') }),
      h('span', { class: `today-tier${tr ? '' : ' plain'}`, text: name }),
      tr ? h('span', { class: 'today-points' }, h('b', { class: 'display num', text: formatNum(o.rating, 0) }), ` ${t('today.points')}`) : null,
      h('span', { class: 'today-lp' }, h('i', { style: `width:${pct}%` })),
      h('span', { class: 'today-rank-sub', text: sub })),
    icon('chevron', 'chev'));
}

/** The seven days of this week: done = filled with a check, today = a gold ring named "today". Tap for the calendar. */
function weekRow() {
  const today = todayKey();
  const days = byDay(store.workouts);
  const keys = weekKeys(today, getLanguage() === 'he' ? 0 : 1);
  const done = keys.filter((k) => days.has(k) || dayDone(store.schedule, k));
  return h('a', { class: 'today-week', href: '#/calendar', 'aria-label': t('today.week.aria', { n: done.length }) },
    keys.map((k) => {
      const pl = planFor(store.schedule, k), on = done.includes(k), isToday = k === today;
      return h('span', { class: `day${on ? ' done' : ''}${isToday ? ' today' : ''}${pl.length && pl.every((e) => e.kind === 'rest') ? ' planned-rest' : ''}${pl.some((e) => e.kind !== 'rest') ? ' planned' : ''}`, 'aria-hidden': 'true' },
        h('i', {}, on ? icon('check') : null), h('span', { text: isToday ? t('today.today') : dayLabel(k, 'narrow') }));
    }));
}

/** "Next workout": the one you planned, else the plan's next day, else the saved workout you used last. Tap it to choose another. */
function nextRow(n) {
  if (n.kind === 'free') return null;
  const meta = [n.exercises ? t('home.exercises', { n: n.exercises }) : null, n.minutes ? t('today.minutes', { n: n.minutes }) : null].filter(Boolean);
  const when = n.scheduled ? n.when : n.kind === 'plan' ? `${t('home.next')} · ${n.sub}` : n.kind === 'starter' ? n.sub : t('home.next');
  if (n.kind === 'starter') return h('div', { class: 'card today-starter' }, // what is in it, so the first tap is not a leap in the dark
    h('div', { class: 'today-starter-head' },
      h('span', { class: 'today-next-icon', 'aria-hidden': 'true' }, n.image ? h('img', { src: n.image, alt: '', width: 56, height: 56, decoding: 'async' }) : icon('workout')),
      h('span', { class: 'today-next-main' }, h('span', { class: 'today-next-when', text: when }), h('span', { class: 'today-next-title', text: n.title })),
      h('span', { class: 'today-next-meta' }, meta.map((m) => h('span', { class: 'num', text: m })))),
    h('ol', { class: 'today-starter-list' }, n.names.map((nm) => h('li', { text: nm }))),
    h('p', { class: 'today-starter-tip', text: t('today.starter.tip') }),
    h('button', { class: 'today-starter-other choose-other', type: 'button', onclick: openChooseWorkout, text: t('today.starter.other') }));
  const last = (n.ids ?? []).map(lastSetLine).find(Boolean); // what you lifted last time in this workout's first exercise you have done
  return h('button', { class: `today-next choose-other${n.kind === 'plan' ? ' plan-next' : ''}`, type: 'button', onclick: openChooseWorkout,
    'aria-label': t('today.next.aria', { when, title: n.title, meta: meta.join(', ') }) },
    h('span', { class: 'today-next-icon', 'aria-hidden': 'true' }, n.image ? h('img', { src: n.image, alt: '', width: 56, height: 56, decoding: 'async' }) : icon('workout')),
    h('span', { class: 'today-next-main' }, h('span', { class: 'today-next-when', text: when }), h('span', { class: 'today-next-title', text: n.title }),
      last ? h('span', { class: 'today-next-last num', text: t('today.lastTime', { set: last }) }) : null),
    h('span', { class: 'today-next-meta' }, meta.map((m) => h('span', { class: 'num', text: m }))),
    icon('chevron', 'chev'));
}

export function startScreen() {
  const n = nextUp();
  const sv = view(store.game.streak, todayKey());
  const claimable = questBoard(data().quests, todayKey(), Date.now(), store.workouts, data().byId, store.game.quests.claimed).filter((q) => q.complete && !q.claimed).length;
  const questDot = claimable > 0 || !!sv.broken;
  const start = h('button', { class: `btn btn-primary today-start${n.kind === 'free' ? ' choose-other' : ''}`, type: 'button', onclick: n.start }, icon('bolt'), h('span', { text: t('home.start') }));
  const actions = h('div', { class: 'today-actions' }, start,
    h('button', { class: 'today-quests', type: 'button', 'aria-label': claimable ? t('today.quests.ready', { n: claimable }) : t('home.quests'), onclick: () => openQuestsSheet() },
      icon('trophy'), questDot ? h('i', { class: 'quest-dot', 'aria-hidden': 'true' }) : null));
  // a brand-new user (design round 2): the ready workout and its start button come first, where the thumb is; the rank card
  // (still "no rank") follows, and the empty week rings wait for the first workout
  if (n.kind === 'starter') return h('main', { class: 'screen today-screen' },
    h('h1', { class: 'sr-only', text: t('home.title') }), topBar(), nextRow(n), actions, crestBlock());
  return h('main', { class: 'screen today-screen' },
    h('h1', { class: 'sr-only', text: t('home.title') }),
    topBar(),
    crestBlock(),
    weekRow(),
    n.kind === 'free' ? null : h('h2', { class: 'today-section', text: t('today.upNext') }),
    nextRow(n),
    n.kind === 'free' ? lastWorkoutCard() : null,
    actions);
}
