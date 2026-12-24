// "Which number do I type?" Hint chip, explanation sheet and the optional bar / machine base weight.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t } from '../core/i18n.mjs';
import { button, numberField, openSheet, segmented, showToast } from './components.js';
import { getSettings, updateSettings } from './storage.js';
import { weightMode, supportsBase, cleanBase, plateBase, BASE_PRESETS } from '../core/load.mjs';
import { baseOf, saveBase } from './store.js';
import { formatKg } from './format.js';

export const weightHint = (ex) => { const m = weightMode(ex); return m ? t(m === 'perhand' && getSettings().dumbbellTotal ? 'weight.mode.perhandTotal' : `weight.mode.${m}`) : ''; };

/** The "weight" square under the exercise name: a short word on which number to type, tap for the explanation. null for exercises where it makes no sense (holds, cardio, bodyweight). */
export function weightChip(ex, onChange) {
  const m = weightMode(ex);
  if (!m || m === 'added') return null;
  const pb = plateBase(ex, baseOf(ex.id));
  const both = m === 'perhand' && getSettings().dumbbellTotal;
  const short = pb != null ? t(`weight.short.base.${m}`, { n: formatKg(pb) }) : t(both ? 'weight.short.perhandTotal' : `weight.short.${m}`);
  const full = pb != null ? t(`weight.chip.base.${m}`, { n: formatKg(pb) }) : t(both ? 'weight.chip.perhandTotal' : `weight.chip.${m}`);
  return h('button', { class: 'ent-fact weight-chip', type: 'button', 'aria-label': `${t('weight.sheet.title')} ${full}`, onclick: () => openWeightSheet(ex, onChange) },
    h('span', { class: 'ent-fact-label' }, t('weight.fact.label'), icon('info')), h('span', { class: 'ent-fact-value', text: short }));
}

export function openWeightSheet(ex, onDone) {
  const can = supportsBase(ex);
  const mode = weightMode(ex);
  const body = h('div', { class: 'stack' }, h('p', { text: weightHint(ex) }));
  let sh;
  if (mode === 'perhand') {
    body.append(
      h('div', { class: 'section-label', text: t('weight.dumb.title') }),
      segmented({ label: t('weight.dumb.title'), value: getSettings().dumbbellTotal ? 'both' : 'one', onChange: async (v) => { await updateSettings({ dumbbellTotal: v === 'both' }); sh.close(); onDone?.(); }, options: [{ value: 'one', label: t('weight.dumb.one') }, { value: 'both', label: t('weight.dumb.both') }] }),
      h('p', { class: 'row-sub', text: t('weight.dumb.hint') }));
  }
  if (can) {
    const f = numberField({ id: 'wb-input', label: t('weight.base.label'), unit: t('unit.kg'), value: baseOf(ex.id) ? String(baseOf(ex.id)) : '' });
    const input = f.querySelector('input');
    input.placeholder = '0';
    const chips = h('div', { class: 'chips-wrap' }, BASE_PRESETS[mode].map((n) => h('button', { class: 'chip chip-select', type: 'button', onclick: () => { input.value = n ? String(n) : ''; } }, n ? `${n}` : t('weight.base.none'))));
    body.append(
      h('div', { class: 'section-label', text: t('weight.base.title') }),
      h('p', { class: 'row-sub', text: t('weight.base.hint') }),
      f, chips,
      button({ label: t('common.save'), block: true, onClick: async () => { await saveBase(ex.id, cleanBase(input.value)); sh.close(); showToast({ message: t('weight.base.saved') }); onDone?.(); } }));
  }
  sh = openSheet({ title: t('weight.sheet.title'), content: body });
}
