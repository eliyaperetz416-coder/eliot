// The wartime screen (OUR DESIGN, see core/war.mjs): looks and behaves like "Updating.". No alerts and no safety
// instructions of its own, only a small link to the Home Front Command. A workout that was already open can be finished.
import { h } from './dom.js';
import { t } from '../core/i18n.mjs';
import { WAR_SITE } from '../core/war.mjs';

const MARK = '<svg viewBox="0 0 64 64" width="88" height="88" aria-hidden="true"><defs><linearGradient id="war-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset=".45" stop-color="#f6cf6a"/><stop offset="1" stop-color="#9a6a18"/></linearGradient></defs><path d="M37 4 L14 36 H29 L24 60 L50 26 H35 L41 4 Z" fill="url(#war-g)"/></svg>';

export function warScreen({ onSwitch, onFinish }) {
  const mark = h('div', { class: 'maint-mark' });
  mark.innerHTML = MARK; // a constant, no user text
  return h('main', { class: 'maint war', role: 'status' }, mark,
    h('h1', { class: 'display', text: t('war.title') }),
    h('p', { text: t('war.body') }),
    h('p', { class: 'war-saved', text: t('war.saved') }),
    h('p', { class: 'war-bye', text: t('war.bye') }),
    onFinish ? h('button', { class: 'btn btn-primary war-finish', type: 'button', onclick: onFinish, text: t('war.finish') }) : null,
    h('button', { class: 'btn btn-ghost maint-lang', type: 'button', onclick: onSwitch, text: t('maint.other') }),
    h('p', { class: 'war-why', text: t('war.why') }),
    h('a', { class: 'war-site', href: WAR_SITE, target: '_blank', rel: 'noopener noreferrer', text: t('war.site') }));
}
