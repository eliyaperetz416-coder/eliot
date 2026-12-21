// Weekly recap (OUR DESIGN, Elia 15.12): this week or last week in numbers, set against the week before, with a picture to share.
// Reads only the saved workouts; it changes nothing (no points, no drachmas, no rank).
import { h } from './dom.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { segmented, emptyState, button, showToast } from './components.js';
import { store, todayKey, shownOverall } from './store.js';
import { weekRecap } from '../core/recap.mjs';
import { yearRecap, recapYears } from '../core/year.mjs';
import { data } from './data.js';
import { cardFileName } from '../core/card.mjs';
import { tierFor, TIER_COLORS } from '../core/ranks.mjs';
import { formatNum, fmtTime } from './format.js';

const loc = () => (getLanguage() === 'he' ? 'he-IL' : 'en-GB');
const firstDay = () => (getLanguage() === 'he' ? 0 : 1);
const dayName = (key, style) => fmtTime({ weekday: style, timeZone: 'UTC' }, Date.parse(`${key}T12:00:00Z`));
const rangeText = (keys) => { try { return new Intl.DateTimeFormat(loc(), { day: 'numeric', month: 'long', timeZone: 'UTC' }).formatRange(Date.parse(`${keys[0]}T12:00:00Z`), Date.parse(`${keys[6]}T12:00:00Z`)); } catch { return '—'; } };

/** The 6 numbers, as [label, value text, difference to the week before (number) or null]. */
export function recapRows(r) {
  const c = r.current, d = r.hasPrevious ? r.delta : null;
  return [
    [t('recap.workouts'), String(c.workouts), d?.workouts ?? null, 'workouts'],
    [t('recap.days'), String(c.days), d?.days ?? null, 'days'],
    [t('fin.sets'), String(c.sets), d?.sets ?? null, 'sets'],
    [t('fin.volume'), `${formatNum(c.volume, 0)} ${t('unit.kg')}`, d?.volume ?? null, 'volume'],
    [t('fin.prs'), String(c.prs), d?.prs ?? null, 'prs'],
    [t('recap.time'), t('recap.minutes', { n: c.minutes }), d?.minutes ?? null, 'minutes'],
  ];
}

/** The 6 numbers of a year: workouts, days, kilograms lifted, records, hours, and the heaviest set (the label names the exercise). */
export function yearRows(r) {
  const c = r.current, ex = r.heaviest ? data().byId[r.heaviest.id] : null;
  return [
    [t('recap.workouts'), String(c.workouts), null, 'workouts'],
    [t('recap.days'), String(c.days), null, 'days'],
    [t('fin.volume'), `${formatNum(c.volume, 0)} ${t('unit.kg')}`, null, 'volume'],
    [t('fin.prs'), String(c.prs), null, 'prs'],
    [t('recap.time'), t('year.hours', { n: formatNum(c.minutes / 60, 0) }), null, 'hours'],
    [ex ? t('year.heaviest', { name: getLanguage() === 'he' ? ex.nameHe : ex.nameEn }) : t('year.heaviest.none'), r.heaviest ? `${formatNum(r.heaviest.weight, 1)} ${t('unit.kg')}` : '–', null, 'heaviest'],
  ];
}

const rankText = () => {
  const o = shownOverall();
  const tr = o && !o.pending ? tierFor(o.rating) : null;
  return tr ? `${t(`tier.${tr.tier}`)}${tr.division ? ' ' + tr.division : ''}` : '';
};

const deltaChip = (n, key) => {
  if (n == null) return null;
  const dir = n > 0 ? 'up' : n < 0 ? 'down' : 'same';
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  const txt = n === 0 ? '=' : `${sign}${formatNum(Math.abs(n), 0)}`;
  return h('span', { class: `recap-delta ${dir}`, 'data-delta': key, dir: 'ltr', 'aria-label': `${t('recap.vs')}: ${txt}`, text: txt });
};

/** dots: [{ text, on }] the week's 7 days or the year's 12 months; rows: the 6 numbers; sub: the line under the title. */
async function renderCard({ title, sub, dots, rows }) {
  try { await Promise.all([document.fonts.load('700 54px Cinzel'), document.fonts.load('700 70px Heebo'), document.fonts.load('400 32px Heebo')]); } catch { /* fonts optional */ }
  const W = 1080, H = 1080, rtl = getLanguage() === 'he';
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const o = shownOverall();
  const tier = o && !o.pending ? tierFor(o.rating)?.tier : null;
  const accent = tier ? TIER_COLORS[tier] : '#ffc43d';
  g.fillStyle = '#0a0b12'; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W / 2, 200, 30, W / 2, 200, 760);
  glow.addColorStop(0, `${accent}44`); glow.addColorStop(1, '#0a0b1200');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  g.strokeStyle = `${accent}88`; g.lineWidth = 6; g.beginPath(); g.roundRect(30, 30, W - 60, H - 60, 56); g.stroke();
  g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = 'center';
  g.fillStyle = accent; g.font = '700 50px Cinzel, serif'; g.fillText('DEMIGOD', W / 2, 125);
  g.fillStyle = '#f4f5fa'; g.font = '700 66px Heebo, system-ui, sans-serif'; g.fillText(title, W / 2, 215, W - 160);
  g.fillStyle = '#b0b5cc'; g.font = '400 34px Heebo, system-ui, sans-serif'; g.fillText(sub, W / 2, 270, W - 160);
  // the seven days, or the twelve months
  const many = dots.length > 7, gap = many ? 80 : 118, rad = many ? 30 : 38, x0 = W / 2 - gap * (dots.length - 1) / 2;
  dots.forEach((d, i) => {
    const x = x0 + i * gap, y = 360;
    g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2);
    if (d.on) { g.fillStyle = accent; g.fill(); } else { g.strokeStyle = '#3a3f58'; g.lineWidth = 4; g.stroke(); }
    g.fillStyle = d.on ? '#0a0b12' : '#8a90ab'; g.font = `700 ${many ? 24 : 30}px Heebo, system-ui, sans-serif`; g.fillText(d.text, x, y + (many ? 9 : 11));
  });
  // the numbers: 2 columns x 3 rows
  rows.forEach(([lab, val], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = col ? W / 2 + 40 : 70, w = W / 2 - 110, y = 470 + row * 150;
    g.fillStyle = '#151827'; g.beginPath(); g.roundRect(x, y, w, 126, 26); g.fill();
    g.direction = 'ltr'; g.textAlign = 'center';
    g.fillStyle = '#f4f5fa'; g.font = '700 54px Heebo, system-ui, sans-serif'; g.fillText(val, x + w / 2, y + 66, w - 30);
    g.direction = rtl ? 'rtl' : 'ltr';
    g.fillStyle = '#8a90ab'; g.font = '400 28px Heebo, system-ui, sans-serif'; g.fillText(lab, x + w / 2, y + 106, w - 30);
  });
  const who = store.profile?.name ?? '';
  g.textAlign = 'center'; g.fillStyle = accent; g.font = '600 34px Heebo, system-ui, sans-serif'; g.fillText(who, W / 2, H - 70, W - 200);
  return c;
}

async function shareRecap(card, fileKey) {
  let blob = null;
  try { const cv = await renderCard(card); blob = await new Promise((res) => cv.toBlob(res, 'image/png')); } catch { blob = null; }
  if (!blob) { showToast({ message: t('share.failed') }); return; }
  const file = new File([blob], cardFileName(fileKey), { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Demigod' }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: file.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  showToast({ message: t('share.downloaded') });
}

export function recapScreen() {
  let pick = '0'; // '0' this week, '1' last week, or a year such as '2026'
  const root = h('main', { class: 'screen recap' });
  const years = recapYears(store.workouts, todayKey());
  const options = [{ value: '0', label: t('recap.this') }, { value: '1', label: t('recap.last') }, ...years.map((y) => ({ value: String(y), label: String(y) }))];
  function draw() {
    const isYear = pick.length === 4;
    const head = [
      h('a', { class: 'back-link', href: '#/ranks' }, icon('chevron', 'chev back-chev'), t('tab.ranks')),
      h('header', { class: 'screen-head' }, h('h1', { text: t(isYear ? 'year.title' : 'recap.title') })),
      segmented({ label: t('recap.title'), value: pick, options, onChange: (v) => { pick = v; draw(); } })];
    if (isYear) {
      const r = yearRecap(store.workouts, Number(pick), data().byId);
      const rank = rankText();
      const sub = rank ? `${pick} · ${rank}` : pick;
      const rows = yearRows(r);
      root.replaceChildren(...head,
        h('p', { class: 'recap-range row-sub', text: sub }),
        h('div', { class: 'recap-year', role: 'img', 'aria-label': `${t('recap.days')}: ${r.current.days}` },
          r.months.map((on, i) => h('span', { class: `recap-month${on ? ' on' : ''}` }, h('b', { text: formatNum(i + 1, 0), 'aria-hidden': 'true' })))),
        r.empty
          ? emptyState({ icon: 'progress', title: t('year.empty.title'), body: t('year.empty.body') })
          : h('div', { class: 'stats-grid recap-grid' }, rows.map(([lab, val, , key]) =>
            h('div', { class: 'stat', 'data-stat': key }, h('span', { class: 'stat-v display num', text: val }), h('span', { class: 'recap-sub' }, h('span', { class: 'stat-l', text: lab }))))),
        r.empty ? null : button({ label: t('year.share'), icon: 'share', block: true, onClick: () => shareRecap({ title: t('year.share.title', { y: pick }), sub, dots: r.months.map((on, i) => ({ text: String(i + 1), on })), rows }, 'year') }));
      return;
    }
    const back = Number(pick);
    const r = weekRecap(store.workouts, todayKey(), { firstDay: firstDay(), back });
    const label = t(back === 0 ? 'recap.this' : 'recap.last');
    root.replaceChildren(...head,
      h('p', { class: 'recap-range row-sub', text: rangeText(r.keys) }),
      h('div', { class: 'recap-week', role: 'img', 'aria-label': `${t('recap.days')}: ${r.current.days}` },
        r.keys.map((k, i) => h('span', { class: `recap-day${r.trained[i] ? ' on' : ''}${k === todayKey() ? ' today' : ''}` }, h('b', { text: dayName(k, 'narrow'), 'aria-hidden': 'true' })))),
      r.empty
        ? emptyState({ icon: 'progress', title: t('recap.empty.title'), body: t('recap.empty.body') })
        : h('div', { class: 'stats-grid recap-grid' }, recapRows(r).map(([lab, val, dl, key]) =>
          h('div', { class: 'stat', 'data-stat': key }, h('span', { class: 'stat-v display num', text: val }), h('span', { class: 'recap-sub' }, h('span', { class: 'stat-l', text: lab }), deltaChip(dl, key))))),
      !r.empty && r.hasPrevious ? h('p', { class: 'recap-vs row-sub', text: t(r.samePoint ? 'recap.vs.same' : 'recap.vs') }) : null,
      r.empty ? null : button({ label: t('recap.share'), icon: 'share', block: true, onClick: () => shareRecap({ title: t('recap.share.title'), sub: `${label} · ${rangeText(r.keys)}`, dots: r.keys.map((k, i) => ({ text: dayName(k, 'narrow'), on: r.trained[i] })), rows: recapRows(r) }, 'week') }));
  }
  draw();
  return root;
}
