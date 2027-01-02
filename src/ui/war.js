// The wartime emergency screen and its small card on Today (OUR DESIGN, see core/war.mjs).
import { h } from './dom.js';
import { t } from '../core/i18n.mjs';
import { WAR_SITE, WAR_PHONES } from '../core/war.mjs';

const site = (cls) => h('a', { class: cls, href: WAR_SITE, target: '_blank', rel: 'noopener noreferrer', text: t('war.site') });

export function warScreen({ onContinue, onSwitch }) {
  return h('main', { class: 'maint war' },
    h('h1', { class: 'display', text: t('war.title') }),
    h('p', { text: t('war.body') }),
    site('btn btn-primary btn-block'),
    h('div', { class: 'war-phones' }, WAR_PHONES.map(([key, number]) => h('a', { class: 'card war-phone', href: `tel:${number}` },
      h('strong', { class: 'num', text: number }), h('span', { class: 'row-sub', text: t(key) })))),
    h('p', { class: 'war-note', text: t('war.noalerts') }),
    h('button', { class: 'btn btn-ghost btn-block war-continue', type: 'button', onclick: onContinue, text: t('war.continue') }),
    h('button', { class: 'btn btn-ghost maint-lang', type: 'button', onclick: onSwitch, text: t('maint.other') }));
}

export function warCard({ onOpen }) {
  return h('div', { class: 'card card-accent war-card', role: 'status' },
    h('p', { text: t('war.card') }),
    h('div', { class: 'stack' }, site('btn btn-primary btn-block'),
      h('button', { class: 'btn btn-ghost btn-block', type: 'button', onclick: onOpen, text: t('war.card.open') })));
}
