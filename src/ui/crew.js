// The crew screen: create or join, leaderboard, status + chat feed.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { button, exThumb, list, listRow, openSheet, segmented, showToast } from './components.js';
import { crew, createCrew, joinCrew, leaveCrew, fetchView, fetchWinners, fetchMessages, sendMessage, markSeen, syncStats, syncPlan, onCrew, pushStatus, enablePush, disablePush, kickMember, makeLeader, renameGroup, newInviteCode, syncGroupInfo, fetchPlanDetail } from './crew-state.js';
import { data } from './data.js';
import { newRoutine, routineEntry } from '../core/routines.mjs';
import { sortBoard, weeklyLeader, lastWinner, idleDays, SORTS, errorKey, normalizeCode, validNick, inviteText, planRows, safeText, MAX_MESSAGE } from '../core/crew.mjs';
import { ACTIVITIES } from '../core/schedule.mjs';
import { getSettings, updateSettings } from './storage.js';
import { saveRoutine, todayKey } from './store.js';
import { TIER_COLORS } from '../core/ranks.mjs';

/** A member's tier comes from the server: only our own tier ids get a colour (v1.51.2, security audit: 'constructor' broke the board). */
const tierHex = (tier) => (typeof tier === 'string' && Object.hasOwn(TIER_COLORS, tier) ? TIER_COLORS[tier] : null);
import { tierInk } from '../core/themes.mjs';
import { shareViaWhatsApp } from './share.js';
import { formatDate, formatDateTime, formatNum } from './format.js';

const PERMANENT_HOURS = 876000;
const signed = (n) => (n > 0 ? `+${n}` : String(n));
const errText = (e) => t(`crew.err.${errorKey(e)}`);

/** "Tell the chat?" switch for a leader action (OUR DESIGN: the leader decides per action). */
function announceBox() {
  let on = true;
  const b = h('button', { class: 'chip chip-select announce-toggle', type: 'button', 'aria-pressed': 'true', onclick: () => { on = !on; b.setAttribute('aria-pressed', String(on)); b.textContent = t(on ? 'crew.announce.on' : 'crew.announce.off'); } }, t('crew.announce.on'));
  return { el: h('div', { class: 'stack' }, h('div', { class: 'row-sub', text: t('crew.announce.label') }), b), get: () => on };
}

/** A small "are you sure" sheet with the announce switch. onGo(announce) */
function confirmSheet({ title, body, label, danger = false, announce = true, onGo }) {
  const ann = announceBox();
  const content = h('div', { class: 'stack' }, h('p', { text: body }), announce ? ann.el : null,
    button({ label, variant: danger ? 'danger' : 'primary', block: true, onClick: async () => { try { await onGo(ann.get()); sh.close(); } catch (e) { showToast({ message: errText(e) }); } } }),
    button({ label: t('common.cancel'), variant: 'ghost', block: true, onClick: () => sh.close() }));
  const sh = openSheet({ title, content });
}

export function crewScreen() {
  const root = h('main', { class: 'screen crew' });
  let sort = 'rating', boardRender = null;
  let view = null, winners = [], loadFailed = false, messages = [], timer = null, busy = false, formMode = 'join';
  const off = onCrew(() => { if (!crew.local) draw(); });

  /* ---------- not in a crew ---------- */
  function startView() {
    const nick = h('input', { class: 'text-input', type: 'text', maxlength: 24, placeholder: t('crew.nick.ph'), 'aria-label': t('crew.nick'), id: 'crew-nick' });
    const code = h('input', { class: 'text-input', type: 'text', maxlength: 8, autocapitalize: 'characters', autocomplete: 'off', dir: 'ltr', placeholder: 'AB23CD', 'aria-label': t('crew.code'), id: 'crew-code' });
    const name = h('input', { class: 'text-input', type: 'text', maxlength: 40, placeholder: t('crew.name.ph'), 'aria-label': t('crew.name'), id: 'crew-name' });
    const msg = h('p', { class: 'field-error', role: 'alert', hidden: true });
    const fail = (text) => { msg.textContent = text; msg.hidden = false; };
    const go = async (btn) => {
      msg.hidden = true;
      const n = validNick(nick.value);
      if (!n) return fail(t('crew.err.bad_nick'));
      btn.disabled = true;
      try {
        if (formMode === 'join') { const c = normalizeCode(code.value); if (c.length !== 6 && c.length !== 8) { btn.disabled = false; return fail(t('crew.err.no_group')); } await joinCrew(c, n); }
        else { if (!name.value.trim()) { btn.disabled = false; return fail(t('crew.err.bad_name')); } await createCrew(name.value.trim(), n); }
        showToast({ message: t('crew.welcome') });
        begin();
        draw();
      } catch (e) { btn.disabled = false; fail(errText(e)); }
    };
    const go2 = button({ label: t(formMode === 'join' ? 'crew.join.go' : 'crew.create.go'), block: true, onClick: (e) => go(e.currentTarget) });
    return [
      h('p', { text: t('crew.intro') }),
      segmented({ label: t('crew.title'), value: formMode, onChange: (v) => { formMode = v; draw(); }, options: [{ value: 'join', label: t('crew.join') }, { value: 'create', label: t('crew.create') }] }),
      h('div', { class: 'stack', style: 'padding-block-start:12px' },
        formMode === 'join' ? h('div', { class: 'field' }, h('label', { for: 'crew-code', text: t('crew.code') }), h('div', { class: 'field-box' }, code)) : h('div', { class: 'field' }, h('label', { for: 'crew-name', text: t('crew.name') }), h('div', { class: 'field-box' }, name)),
        h('div', { class: 'field' }, h('label', { for: 'crew-nick', text: t('crew.nick') }), h('div', { class: 'field-box' }, nick)),
        msg, go2),
    ];
  }

  /* ---------- in a crew ---------- */
  const tierLabel = (s) => (s.tier ? `${t(`tier.${s.tier}`)}${s.division ? ` ${s.division}` : ''}` : t('crew.unranked'));
  const metric = { rating: (s) => (s.rating != null ? formatNum(s.rating, 0) : '–'), level: (s) => t('game.level', { n: s.level ?? 1 }), week: (s) => `${formatNum(s.weekVolume ?? 0, 0)} ${t('unit.kg')}`, streak: (s) => t('game.streakDays', { n: s.streak ?? 0 }) };

  /** The weekly challenge (OUR DESIGN, Elia 15.12): who leads the volume race since Monday. Never allowed to break the board. */
  const iso = (x) => `\u2068${x}\u2069`; // keeps a Latin nickname from scrambling the order of a Hebrew line
  function weekCard() {
    try {
      const w = weeklyLeader(view.members, todayKey());
      const last = lastWinner(winners, todayKey());
      if (!w && !last) return null;
      const lastLine = last ? h('div', { class: 'crew-week-last', 'data-winner': last.nickname },
        icon('crown'), h('span', { text: last.id === crew.local.memberId ? t('crew.week.lastYou', { kg: iso(formatNum(last.volume, 0)) }) : t('crew.week.last', { name: iso(last.nickname), kg: iso(formatNum(last.volume, 0)) }) })) : null;
      const winnersRow = winners.length ? h('button', { class: 'crew-winners-open', type: 'button', onclick: openWinners }, t('crew.winners.open'), icon('chevron', 'chev')) : null;
      if (!w) return h('section', { class: 'card crew-week' }, h('div', { class: 'crew-week-head' }, icon('trophy'), h('div', { class: 'row-title', text: t('crew.week.title') })), lastLine, winnersRow);
      const mine = w.id === crew.local.memberId, kg = formatNum(w.volume, 0);
      return h('section', { class: 'card crew-week', 'data-leader': w.nickname },
        h('div', { class: 'crew-week-head' }, icon('trophy'), h('div', { class: 'row-title', text: t('crew.week.title') })),
        h('div', { class: 'crew-week-line', text: mine ? t('crew.week.you', { kg }) : t('crew.week.leads', { name: w.nickname, kg }) }),
        h('div', { class: 'row-sub', text: t('crew.week.left', { n: w.daysLeft }) }),
        lastLine,
        winnersRow,
        h('div', { class: 'row-sub', text: t('crew.week.note') }));
    } catch { return null; }
  }

  /** The last 8 weekly winners (OUR DESIGN, Elia 22.12): week, name, volume. A crown is all they get, it is worth nothing in the game. */
  function openWinners() {
    const monday = (k) => formatDate(Date.parse(`${k}T12:00:00Z`), { day: 'numeric', month: 'short', timeZone: 'UTC' });
    openSheet({ title: t('crew.winners.title'), content: h('div', { class: 'stack crew-winners' },
      list(winners.map((x) => listRow({ title: x.id === crew.local.memberId ? `${x.nickname} · ${t('crew.you')}` : x.nickname, sub: t('crew.winners.week', { date: monday(x.week) }), icon: 'crown', end: h('bdi', { class: 'num', text: `${formatNum(x.volume, 0)} ${t('unit.kg')}` }) }))),
      h('p', { class: 'row-sub', text: t('crew.winners.note') })) });
  }

  /** The crown sits next to last week's winner for one week. */
  const crownOf = (m) => { const l = lastWinner(winners, todayKey()); return l && l.id === m.id ? h('span', { class: 'crew-crown', role: 'img', 'aria-label': t('crew.crown') }, icon('crown')) : null; };

  function boardView() {
    const members = sortBoard(view.members, sort);
    return [
      weekCard(),
      segmented({ label: t('crew.sort'), value: sort, onChange: (v) => { sort = v; boardRender?.(); }, options: SORTS.map((s) => ({ value: s, label: t(`crew.sort.${s}`) })) }),
      h('div', { class: 'list crew-board', style: 'margin-block-start:12px' }, members.map((m, i) => {
        const s = m.stats ?? {};
        const mine = m.id === crew.local.memberId;
        const idle = mine ? 0 : idleDays(m, todayKey()); // OUR DESIGN: shown grey, nothing else changes (rank and order stay)
        return h('button', { class: `row crew-row${mine ? ' me' : ''}${idle ? ' crew-idle' : ''}`, type: 'button', 'data-nick': m.nickname, onclick: () => friendSheet(m, mine) },
          h('span', { class: 'crew-pos display num', text: String(i + 1) }),
          h('span', { class: 'row-main' },
            h('span', { class: 'row-title' }, mine ? `${m.nickname} · ${t('crew.you')}` : m.nickname, crownOf(m), m.leader ? leaderChip() : null),
            h('span', { class: 'row-sub' }, s.tier ? h('span', { style: `color:${tierInk(tierHex(s.tier), document.documentElement.dataset.theme)}`, text: tierLabel(s) }) : t('crew.unranked'), ` · ${t('game.level', { n: s.level ?? 1 })} · `, h('bdi', { class: 'num', text: `${formatNum(s.weekVolume ?? 0, 0)} ${t('unit.kg')}` })),
            idle ? h('span', { class: 'row-sub crew-idle-note', text: t('crew.idle', { n: idle }) }) : null),
          h('span', { class: 'crew-val display num' }, h('bdi', { text: metric[sort](s) })));
      })),
      h('p', { class: 'row-sub', style: 'padding-block-start:8px', text: t('crew.board.note') }),
    ];
  }

  const dotColor = (s) => (s?.tier === 'greekgod' ? '#7df9ff' : tierHex(s?.tier) ?? 'var(--text-mute)');
  const byRating = () => sortBoard(view.members, 'rating');

  /** The top three under the header (place, nickname, tier dot). Tap it for the podium and the whole board. */
  function top3Strip() {
    return h('button', { class: 'crew-top3', type: 'button', 'aria-label': t('crew.board.open'), onclick: openBoardSheet },
      byRating().slice(0, 3).map((m, i) => h('span', { class: 'crew-top3-item' },
        h('b', { class: 'display num', text: String(i + 1) }), h('span', { class: 'tier-dot', style: `background:${dotColor(m.stats)}`, 'aria-hidden': 'true' }),
        h('span', { class: 'crew-top3-nick', text: m.nickname }))),
      icon('chevron', 'chev'));
  }

  function podium() {
    const top = byRating().slice(0, 3);
    const order = [top[1], top[0], top[2]].filter(Boolean); // second, first, third: the winner in the middle
    return h('div', { class: 'crew-podium' }, order.map((m) => {
      const place = top.indexOf(m) + 1;
      return h('div', { class: `crew-pod p${place}` },
        h('span', { class: 'crew-pod-nick', text: m.nickname }),
        h('span', { class: 'crew-pod-val display num' }, h('span', { class: 'tier-dot', style: `background:${dotColor(m.stats)}`, 'aria-hidden': 'true' }), m.stats?.rating != null ? formatNum(m.stats.rating, 0) : '–'),
        h('span', { class: 'crew-pod-step display num', text: String(place) }));
    }));
  }

  function openBoardSheet() {
    const body = h('div', { class: 'stack crew-board-sheet' });
    boardRender = () => { if (body.isConnected || !body.parentNode) body.replaceChildren(podium(), ...boardView()); };
    openSheet({ title: t('crew.tab.board'), content: body, tall: true });
    boardRender();
  }

  const weekday = (d) => new Intl.DateTimeFormat(getLanguage() === 'he' ? 'he-IL' : 'en-GB', { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 9, 11 + d)); // 2026-10-11 is a Sunday
  const itemName = (it) => (it.kind === 'rest' ? t('sched.rest') : it.kind === 'activity' ? (ACTIVITIES.includes(it.name) ? t(`sched.act.${it.name}`) : it.name || t('sched.act.other')) : it.name || t('crew.p.workout'));
  const dayText = (r) => (r.items.length ? r.items.map(itemName).join(' + ') : t('sched.none'));

  /** A friend's strength workout: the exercises with sets and reps (no weights), and a button that saves a copy to your own workouts. */
  function workoutPeek({ name, nick, list: items }) {
    const title = name || t('crew.p.workout');
    const body = h('div', { class: 'stack crew-peek' });
    const sh = openSheet({ title: `${title} · ${nick}`, tall: true, content: body });
    const byId = data().byId;
    const exName = (ex) => (getLanguage() === 'he' ? ex.nameHe : ex.nameEn);
    let saved = null;
    const draw2 = () => body.replaceChildren(
      h('div', { class: 'list' }, items.map((x) => { const ex = byId[x.e]; return h('div', { class: 'row crew-peek-row' }, exThumb(ex, 48), h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: exName(ex) }), h('span', { class: 'row-sub num', dir: 'ltr', text: `${x.s}×${x.a === x.b ? x.a : `${x.a}-${x.b}`}` }))); })),
      h('p', { class: 'row-sub', text: t('crew.peek.note', { name: nick }) }),
      saved
        ? h('a', { class: 'btn btn-primary btn-block', href: `#/routine/${saved.id}`, onclick: () => sh.close() }, t('crew.peek.open'))
        : button({ label: t('crew.peek.add'), icon: 'plus', block: true, onClick: async () => {
          const r = newRoutine({ name: safeText(`${title} · ${nick}`, 60) });
          r.entries = items.map((x) => routineEntry(byId[x.e], { sets: x.s, repsMin: x.a, repsMax: x.b }));
          await saveRoutine(r); saved = r; showToast({ message: t('crew.peek.added') }); draw2();
        } }));
    draw2();
  }

  /** A friend's profile: rank, numbers and (if they share it) the week plan. Opens from the leaderboard. */
  function friendSheet(m, mine) {
    const s = m.stats ?? {};
    let detailP = null; // fetched when you first tap one of their workouts
    const detail = () => (detailP ??= fetchPlanDetail(m.id).catch(() => ({})));
    const peek = async (it) => {
      const list = ((await detail())[it.detailKey] ?? []).filter((x) => data().byId[x.e]);
      if (!list.length) { showToast({ message: t('crew.p.noDetail') }); return; }
      workoutPeek({ name: it.name, nick: m.nickname, list });
    };
    const rows = planRows(m.plan, todayKey());
    const stat = (label, value) => h('div', { class: 'stat' }, h('span', { class: 'stat-v display num' }, h('bdi', { text: value })), h('span', { class: 'stat-l', text: label }));
    const plan = rows
      ? h('div', { class: 'list crew-plan' }, rows.map((r) => h('div', { class: `row crew-plan-row${r.trained ? ' trained' : ''}` },
        h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: weekday(r.weekday) }), h('span', { class: 'row-sub crew-day-items' }, r.items.length ? r.items.map((it) => (it.kind === 'workout' ? h('button', { class: 'chip chip-select crew-workout', type: 'button', onclick: () => peek(it) }, itemName(it), ' ›') : h('span', { class: `sched-${it.kind}`, text: itemName(it) }))) : t('sched.none'))),
        r.trained ? h('span', { class: 'plan-done', 'aria-label': t('crew.p.trained') }, icon('check')) : null)))
      : h('p', { class: 'row-sub', text: mine ? t('crew.p.mineOff') : t('crew.p.notShared', { name: m.nickname }) });
    const afterLeaderAction = async () => { view = null; await refreshFeed(true); };
    const sh = openSheet({ title: mine ? `${m.nickname} · ${t('crew.you')}` : m.nickname, tall: true, content: h('div', { class: 'stack crew-friend' },
      h('div', { class: 'row-sub' }, s.tier ? h('span', { style: `color:${tierInk(tierHex(s.tier), document.documentElement.dataset.theme)}`, text: tierLabel(s) }) : t('crew.unranked'), s.rating != null ? ` · ${formatNum(s.rating, 0)}` : ''),
      h('div', { class: 'stats-grid' },
        stat(t('crew.sort.level'), String(s.level ?? 1)), stat(t('crew.sort.streak'), t('game.streakDays', { n: s.streak ?? 0 })),
        stat(t('crew.p.week'), `${formatNum(s.weekVolume ?? 0, 0)} ${t('unit.kg')}`), stat(t('crew.p.month'), String(s.monthWorkouts ?? 0))),
      m.leader ? h('div', { class: 'row-sub' }, leaderChip(), ' ', t('crew.leader.is', { name: m.nickname })) : null,
      h('div', { class: 'section-label', text: t('crew.p.plan') }), plan,
      isLeader() && !mine ? h('div', { class: 'stack crew-leader-tools' },
        h('div', { class: 'section-label', text: t('crew.leader.tools') }),
        button({ label: t('crew.leader.make'), variant: 'secondary', block: true, onClick: () => confirmSheet({ title: t('crew.leader.make'), body: t('crew.leader.make.body', { name: m.nickname }), label: t('crew.leader.make.go'), onGo: async (announce) => { await makeLeader(m.id, announce); sh.close(); await afterLeaderAction(); } }) }),
        button({ label: t('crew.kick'), variant: 'danger', block: true, onClick: () => confirmSheet({ title: t('crew.kick'), body: t('crew.kick.body', { name: m.nickname }), label: t('crew.kick.go'), danger: true, onGo: async (announce) => { await kickMember(m.id, announce); sh.close(); await afterLeaderAction(); } }) })) : null) });
  }

  function shareBox(again = draw) {
    const on = !!getSettings().sharePlan;
    return h('section', { class: 'card crew-share', style: 'margin-block-start:12px' },
      h('h2', { text: t('crew.share.plan.title') }),
      h('p', { text: t('crew.share.plan.body') }),
      segmented({ label: t('crew.share.plan.title'), value: on ? 'on' : 'off', onChange: async (v) => { await updateSettings({ sharePlan: v === 'on' }); await syncPlan(); again(); }, options: [{ value: 'off', label: t('crew.share.plan.off') }, { value: 'on', label: t('crew.share.plan.on') }] }),
      h('p', { class: 'row-sub', text: t('crew.privacy.note') }),
      h('a', { class: 'row-sub', href: '#/privacy', text: t('privacy.link') }));
  }

  const hoursText = (h24) => (h24 >= PERMANENT_HOURS / 2 ? t('crew.permanent') : h24 % 24 === 0 ? t('crew.days', { n: h24 / 24 }) : t('crew.hours', { n: h24 }));
  const sysText = (m) => {
    const [kind, arg] = String(m.body).split(':');
    if (kind === 'suspended') return t('crew.sys.suspended', { name: m.nickname, time: hoursText(Number(arg)) });
    if (kind === 'unsuspended') return t('crew.sys.unsuspended', { name: m.nickname });
    if (kind === 'adjust') return Number(arg) ? t('crew.sys.adjust', { name: m.nickname, n: signed(Number(arg)) }) : t('crew.sys.adjust0', { name: m.nickname });
    if (kind === 'gift') return t('crew.sys.gift', { name: m.nickname, n: arg });
    return t(({ created: 'crew.sys.created', removed: 'crew.sys.removed', leader: 'crew.sys.leader' })[kind] ?? 'crew.sys.joined', { name: m.nickname });
  };
  const isLeader = () => !!view?.me?.leader;
  const leaderChip = () => h('span', { class: 'chip chip-leader', text: t('crew.leader') });
  function feedView() {
    const mine = crew.local.memberId;
    const bubbles = messages.length ? messages.map((m) => (m.kind === 'system'
      ? h('div', { class: 'crew-sys', text: sysText(m) })
      : h('div', { class: `crew-msg ${m.kind}${m.member_id === mine ? ' mine' : ''}` },
        h('div', { class: 'crew-meta' }, h('b', { text: m.nickname }), view?.members?.find((x) => x.id === m.member_id)?.leader ? leaderChip() : null, m.kind === 'status' ? h('span', { class: 'chip chip-primary', text: t('crew.status') }) : null, h('span', { class: 'row-sub', text: formatDateTime(Date.parse(m.created_at)) })),
        h('div', { class: 'crew-body', dir: 'auto', text: m.body })))) : [h('p', { class: 'row-sub center', text: t('crew.feed.empty') })];
    const input = h('input', { class: 'text-input', type: 'text', maxlength: MAX_MESSAGE, enterkeyhint: 'send', autocomplete: 'off', placeholder: t('crew.say.ph'), 'aria-label': t('crew.say'), id: 'crew-say' });
    const send = async (body, k = 'chat') => {
      const text = String(body).trim();
      if (!text) return;
      try { await sendMessage(k, text); input.value = ''; await refreshFeed(true); } catch (e) { showToast({ message: errText(e) }); }
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(input.value); });
    const statusSheet = () => {
      const sh = openSheet({ title: t('crew.status'), content: h('div', { class: 'stack' }, ['going', 'done', 'rest'].map((q) =>
        button({ label: t(`crew.q.${q}`), variant: 'secondary', block: true, onClick: () => { sh.close(); send(t(`crew.q.${q}`), 'status'); } }))) });
    };
    return [
      h('div', { class: 'crew-feed', id: 'crew-feed', 'aria-live': 'polite' }, bubbles),
      h('div', { class: 'crew-compose' },
        h('button', { class: 'icon-btn crew-status-btn', type: 'button', 'aria-label': t('crew.status'), onclick: statusSheet }, icon('bolt')),
        h('div', { class: 'field-box' }, input), h('button', { class: 'icon-btn send-btn', type: 'button', 'aria-label': t('crew.send'), onclick: () => send(input.value) }, icon('upload'))),
    ];
  }

  async function invite() {
    const url = `${location.origin}${location.pathname}`.replace(/index\.html$/, '');
    const r = await shareViaWhatsApp(inviteText({ name: crew.local.name, code: crew.local.code, url }, getLanguage()));
    if (r === 'copied') showToast({ message: t('crew.invite.copied') });
  }

  function leave() {
    const body = h('div', { class: 'stack' }, h('p', { text: t('crew.leave.body') }),
      button({ label: t('crew.leave.go'), variant: 'danger', block: true, onClick: async () => { try { await leaveCrew(); clearInterval(timer); timer = null; view = null; winners = []; messages = []; sh.close(); showToast({ message: t('crew.left') }); draw(); } catch (e) { showToast({ message: errText(e) }); } } }),
      button({ label: t('common.cancel'), variant: 'ghost', block: true, onClick: () => sh.close() }));
    const sh = openSheet({ title: t('crew.leave'), content: body });
  }

  function notifyBox(again = draw) {
    const box = h('section', { class: 'card crew-push', style: 'margin-block: 12px' });
    pushStatus().then((st) => box.replaceChildren(
      h('h2', { text: t('crew.push.title') }),
      h('p', { text: t(`crew.push.state.${st}`) }),
      st === 'off' ? button({ label: t('crew.push.enable'), icon: 'bolt', block: true, onClick: async () => {
        try { await enablePush(); showToast({ message: t('crew.push.enabled') }); again(); } catch (e) { showToast({ message: t(e.message === 'denied' ? 'crew.push.state.denied' : e.message === 'unsupported' ? 'crew.push.state.unsupported' : 'crew.err.generic'), duration: 6000 }); }
      } }) : null,
      st === 'on' ? button({ label: t('crew.push.disable'), variant: 'secondary', block: true, onClick: async () => { if (!(await disablePush())) showToast({ message: t('set.notify.offline') }); again(); } }) : null));
    return box;
  }

  /** Leader: rename the crew, make a new invite code. Everyone else sees who the leader is. */
  function leaderBox(again) {
    const lead = view?.members?.find((x) => x.leader);
    if (!isLeader()) return lead ? h('p', { class: 'row-sub' }, leaderChip(), ' ', t('crew.leader.is', { name: lead.nickname })) : null;
    const name = h('input', { class: 'text-input', type: 'text', maxlength: 40, value: crew.local.name, 'aria-label': t('crew.rename'), id: 'crew-rename' });
    return h('section', { class: 'card crew-leader-box' },
      h('h2', {}, leaderChip(), ' ', t('crew.leader.tools')),
      h('div', { class: 'field' }, h('label', { for: 'crew-rename', text: t('crew.rename') }), h('div', { class: 'field-box' }, name)),
      button({ label: t('common.save'), variant: 'secondary', block: true, onClick: async () => { try { await renameGroup(name.value); showToast({ message: t('crew.renamed') }); draw(); again(); } catch (e) { showToast({ message: errText(e) }); } } }),
      button({ label: t('crew.newcode'), variant: 'ghost', block: true, onClick: () => confirmSheet({ title: t('crew.newcode'), announce: false, body: t('crew.newcode.body'), label: t('crew.newcode.go'), onGo: async () => { await newInviteCode(); draw(); again(); } }) }));
  }

  /** Code, notifications, plan sharing and leaving live in a small sheet behind the gear, so the chat has the whole screen. */
  function openGroupSheet() {
    const body = h('div', { class: 'stack crew-settings' });
    const render = () => body.replaceChildren(
      h('section', { class: 'card crew-head crew-codebar' },
        h('div', {}, h('div', { class: 'row-sub', text: t('crew.code.label') }), h('div', { class: 'display crew-code num', dir: 'ltr', text: crew.local.code })),
        button({ label: t('crew.invite'), icon: 'share', variant: 'secondary', onClick: invite })),
      leaderBox(render),
      notifyBox(render),
      shareBox(render),
      list([listRow({ title: t('crew.leave'), sub: t('crew.leave.sub'), icon: 'trash', onClick: () => { sh.close(); leave(); } })]));
    const sh = openSheet({ title: t('crew.settings'), content: body, tall: true });
    render();
  }

  /** Chat first (OUR DESIGN, redesign): the top-three strip, then the chat fills the screen. */
  function joinedView() {
    // skeleton bars while the crew loads (OUR DESIGN, Elia 10.12): the shape of what is coming instead of a word
    // no connection on the first load: say so and offer a retry instead of bars that never fill (23.12)
    if (!view && loadFailed) return [h('div', { class: 'stack crew-offline', role: 'status' }, h('p', { text: t('crew.err.offline') }), button({ label: t('ob.migrate.retry'), block: true, onClick: () => { loadFailed = false; draw(); refreshFeed(true); } }))];
    return !view ? [h('div', { class: 'skel-list', role: 'status', 'aria-label': t('common.loading') },
      [0, 1, 2, 3].map((i) => h('div', { class: 'skel-row', 'aria-hidden': 'true' }, h('i', { class: 'skel skel-dot' }), h('span', {}, h('i', { class: 'skel skel-line' }), h('i', { class: `skel skel-line short${i % 2 ? ' shorter' : ''}` })))))] : [top3Strip(), ...feedView()];
  }

  function draw() {
    const keep = document.getElementById('crew-say')?.value ?? '';
    root.replaceChildren(
      h('header', { class: 'screen-head crew-headbar' },
        h('div', { class: 'crew-title' }, h('h1', { text: crew.local ? crew.local.name : t('crew.title') }),
          crew.local && view ? h('div', { class: 'row-sub crew-head-sub', text: t('crew.members', { n: view.members.length }) }) : null),
        crew.local ? h('button', { class: 'icon-btn crew-invite', type: 'button', 'aria-label': t('crew.invite'), onclick: invite }, icon('share')) : null,
        crew.local ? h('button', { class: 'icon-btn crew-gear', type: 'button', 'aria-label': t('crew.settings'), onclick: openGroupSheet }, icon('settings')) : null),
      ...(crew.local ? joinedView() : startView()));
    const say = document.getElementById('crew-say'); if (say && keep) say.value = keep;
    const feed = document.getElementById('crew-feed'); if (feed) feed.scrollTop = feed.scrollHeight;
  }

  async function markRead() { if (messages.length) await markSeen(messages[messages.length - 1].id); }
  async function refreshFeed(scroll = false) {
    if (!crew.local || busy) return;
    busy = true;
    try {
      const lastId = messages.length ? messages[messages.length - 1].id : 0;
      const fresh = await fetchMessages(lastId, lastId ? 100 : 60);
      const [v, wins] = await Promise.all([fetchView(), fetchWinners()]);
      const winnersChanged = JSON.stringify(wins) !== JSON.stringify(winners);
      winners = wins;
      const changed = winnersChanged || fresh.length || JSON.stringify(v.members) !== JSON.stringify(view?.members) || JSON.stringify(v.group) !== JSON.stringify(view?.group) || !!v.me?.leader !== !!view?.me?.leader;
      await syncGroupInfo(v.group);
      loadFailed = false;
      view = v; messages = [...messages, ...fresh];
      if (changed || scroll) { draw(); if (changed) boardRender?.(); }
      markRead();
    } catch (e) {
      if (errorKey(e) === 'not_member') { await leaveCrew().catch(() => {}); showToast({ message: t('crew.removed') }); draw(); }
      else if (!view && !loadFailed) { loadFailed = true; draw(); }
    } finally { busy = false; }
  }

  function begin() {
    if (timer || !crew.local) return;
    syncStats(true);
    refreshFeed();
    timer = setInterval(() => { if (document.visibilityState === 'visible') refreshFeed(); }, 7000);
  }
  draw();
  begin();
  root._dispose = () => { clearInterval(timer); off(); };
  return root;
}
