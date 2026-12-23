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

/** Opens the sheet. `auto` adds the "as last time" row (saved workouts). `onPick(bar)` gets undefined, null or an id. */
export function openBarSheet({ ex, cur, auto = false, onPick }) {
  const list = barsFor(ex);
  const std = list.find((b) => b.std);
  const lang = getLanguage();
  let sh;
  const row = (label, bar, iconId, sub) => h('button', { class: 'row bar-row', type: 'button', onclick: () => { sh.close(); onPick(bar); } },
    iconId === 'auto' ? h('span', { class: 'bar-ico bar-ico-lg bar-ico-auto' }, icon('refresh')) : iconId ? barIcon(iconId, 'bar-ico bar-ico-lg') : h('span', { class: 'bar-ico bar-ico-lg' }),
    h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: label }), sub ? h('span', { class: 'row-sub', text: sub }) : null),
    cur === bar ? h('span', { class: 'row-icon bar-check' }, icon('check')) : null);
  sh = openSheet({ title: t('bars.title'), content: h('div', { class: 'stack' },
    h('div', { class: 'list' },
      auto ? row(t('bars.auto'), undefined, 'auto', t('bars.auto.hint')) : null,
      std ? row(t('bars.default', { name: barName(std.id, lang) }), null, std.id) : row(t('bars.std.none'), null, null),
      list.filter((b) => !b.std).map((b) => row(barName(b.id, lang), b.id, b.id))),
    h('p', { class: 'row-sub', text: auto ? t('bars.hint.saved') : t('bars.hint') })) });
  return sh;
}

/** The chip: a small picture, "Bar: name", tap to change. `cur` as above. */
export function barChip({ ex, cur, auto = false, extra = '', onPick }) {
  if (!barsFor(ex).length) return null;
  const name = barLabel(ex, cur);
  const id = cur ?? barsFor(ex).find((b) => b.std)?.id ?? null;
  return h('button', { class: `chip chip-select bar-chip${cur ? ' on' : ''}${extra ? ` ${extra}` : ''}`, type: 'button', 'aria-label': t('bars.aria', { name }), onclick: () => openBarSheet({ ex, cur, auto, onPick }) },
    cur === undefined ? null : barIcon(id), `${t('bars.label')}: ${name}`);
}
