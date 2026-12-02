// "Report a problem or suggest an idea" (OUR DESIGN). Sent straight to the closed feedback inbox on the server
// (migration 024); Claude reads it when Elia asks. Only the text, its kind, the app version and where it was opened are
// sent; the phone is known only by the same random device code as exercise requests. If sending fails, the text stays.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { button, segmented, showToast } from './components.js';
import { buildFeedback, feedbackError, FEEDBACK_MAX } from '../core/feedback.mjs';
import { rpc } from './crew-api.js';
import { deviceCode } from './request-state.js';
import { APP_VERSION } from '../version.js';

const draft = { kind: 'bug', text: '' }; // kept while the app is open, so a failed send or a visit elsewhere loses nothing

export function feedbackScreen(param) {
  const from = param === 'crash' ? 'crash' : 'settings';
  const root = h('main', { class: 'screen' });
  let attempted = false, sending = false;
  function draw() {
    const res = buildFeedback(draft);
    const text = h('textarea', { class: 'notes-input', rows: 6, maxlength: FEEDBACK_MAX, dir: 'auto', placeholder: t(`fb.ph.${draft.kind}`), 'aria-label': t('fb.text'), id: 'fb-text' }, draft.text);
    text.addEventListener('input', () => { draft.text = text.value; });
    root.replaceChildren(
      h('a', { class: 'back-link', href: from === 'crash' ? '#/profile' : '#/settings' }, icon('chevron', 'chev back-chev'), t(from === 'crash' ? 'fb.back.home' : 'fb.back')),
      h('header', { class: 'screen-head' }, icon('chat', 'mark'), h('h1', { text: t('fb.title') })),
      h('p', { text: t('fb.intro') }),
      h('section', { class: 'card', style: 'margin-block-start:12px' },
        h('div', { class: 'stack' },
          h('div', { class: 'field' }, h('label', { text: t('fb.kind') }),
            segmented({ label: t('fb.kind'), value: draft.kind, onChange: (v) => { draft.kind = v; draw(); },
              options: ['bug', 'idea', 'other'].map((k) => ({ value: k, label: t(`fb.kind.${k}`) })) })),
          h('div', { class: 'field' }, h('label', { for: 'fb-text', text: t('fb.text') }), text,
            attempted && !res.ok ? h('p', { class: 'field-error', role: 'alert', text: t('fb.err.empty') }) : null),
          button({ label: t('fb.send'), icon: 'share', block: true, disabled: sending, onClick: async () => {
            attempted = true;
            const r = buildFeedback(draft, { version: APP_VERSION, screen: from, lang: getLanguage() });
            if (!r.ok) { draw(); return; }
            sending = true; draw();
            try {
              await rpc('submit_feedback', { p_device: await deviceCode(), p_kind: r.value.kind, p_body: r.value.body, p_version: r.value.version, p_screen: r.value.screen, p_lang: r.value.lang });
              draft.text = ''; attempted = false;
              showToast({ message: t('fb.sent'), duration: 5000 });
            } catch (e) {
              showToast({ message: t(`fb.err.${feedbackError(e?.message)}`), duration: 6000 });
            }
            sending = false; draw();
          } }),
          h('p', { class: 'row-sub', text: t('fb.privacy') }))));
  }
  draw();
  return root;
}
