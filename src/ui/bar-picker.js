// The bar or handle picker, shared by the live workout, a saved workout, History and the "what do I need" sheet (OUR DESIGN, 2026-12-23).
// `cur`: undefined = "as last time" (saved workouts only), null = the standard bar, else a bar id.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { barsFor, barName } from '../core/bars.mjs';
import { barIcon } from './bar-icons.js';
import { openSheet } from './components.js';

/** What a choice is called: the bar's name, the standard bar's name, or "as last time". */
export function barLabel(ex, cur) {
  const list = barsFor(ex);
  const std = list.find((b) => b.std);
  if (cur === undefined) return t('bars.auto');
  if (cur) return barName(cur, getLanguage());
  return std ? barName(std.id, getLanguage()) : t('bars.none');
}

/** The picture tile of a choice: the bar's picture, or a plain icon when there is none. */
const thumb = (id, plain, cls = 'bar-thumb') => barIcon(id, cls) ?? h('span', { class: `${cls} bar-thumb-plain`, 'aria-hidden': 'true' }, icon(plain));

/** Opens the sheet: a card with a picture for every bar. `auto` adds "as last time" (saved workouts). `onPick(bar)` gets undefined, null or an id. */
export function openBarSheet({ ex, cur, auto = false, onPick }) {
  const list = barsFor(ex);
  const std = list.find((b) => b.std);
  const lang = getLanguage();
  let sh;
  const card = (label, bar, picture, sub, wide = false) => h('button', { class: `bar-row bar-card${wide ? ' bar-wide' : ''}${cur === bar ? ' sel' : ''}`, type: 'button', 'aria-pressed': String(cur === bar), onclick: () => { sh.close(); onPick(bar); } },
    picture,
    h('span', { class: 'bar-card-text' }, h('span', { class: 'row-title', text: label }), sub ? h('span', { class: 'row-sub', text: sub }) : null),
    cur === bar ? h('span', { class: 'bar-check' }, icon('check')) : null);
  sh = openSheet({ title: t('bars.title'), content: h('div', { class: 'stack' },
    h('div', { class: 'bar-grid' },
      auto ? card(t('bars.auto'), undefined, thumb(null, 'refresh'), t('bars.auto.hint'), true) : null,
      std ? card(t('bars.default', { name: barName(std.id, lang) }), null, thumb(std.id, 'workout')) : card(t('bars.std.none'), null, thumb(null, 'workout'), null, true),
      list.filter((b) => !b.std).map((b) => card(barName(b.id, lang), b.id, thumb(b.id, 'workout')))),
    h('p', { class: 'row-sub', text: auto ? t('bars.hint.saved') : t('bars.hint') })) });
  return sh;
}

/** The button next to an exercise: the picture, "Bar" and its name, tap to change. `cur` as above. */
export function barChip({ ex, cur, auto = false, extra = '', onPick }) {
  if (!barsFor(ex).length) return null;
  const name = barLabel(ex, cur);
  const id = cur ?? barsFor(ex).find((b) => b.std)?.id ?? null;
  return h('button', { class: `bar-chip${cur ? ' on' : ''}${extra ? ` ${extra}` : ''}`, type: 'button', 'aria-label': t('bars.aria', { name }), onclick: () => openBarSheet({ ex, cur, auto, onPick }) },
    cur === undefined ? thumb(null, 'refresh') : thumb(id, 'workout'),
    h('span', { class: 'bar-chip-text' }, h('span', { class: 'bar-chip-label', text: t('bars.label') }), h('span', { class: 'bar-chip-name', text: name })),
    icon('chevron', 'chev'));
}
