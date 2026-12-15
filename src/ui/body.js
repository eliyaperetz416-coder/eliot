// Progress photos and body measurements (OUR DESIGN, Elia 15.12). Everything stays on this phone.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { button, card, emptyState, numberField, openSheet, showToast } from './components.js';
import { todayKey } from './store.js';
import { MEASURES, cleanMeasure, deltas, comparePair } from '../core/body.mjs';
import { loadBody, loadPhoto, addBodyEntry, removeBodyEntry } from './body-store.js';
import { formatNum } from './format.js';

const loc = () => (getLanguage() === 'he' ? 'he-IL' : 'en-GB');
const dayText = (k) => new Intl.DateTimeFormat(loc(), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(`${k}T12:00:00Z`));
const mName = (k) => t(`body.m.${k}`);

export function bodyScreen() {
  const root = h('main', { class: 'screen body' });
  let urls = [];
  const revoke = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };
  async function photoEl(id, cls) {
    const blob = await loadPhoto(id);
    if (!blob) return h('span', { class: `${cls} body-nophoto`, 'aria-hidden': 'true' }, icon('profile'));
    const u = URL.createObjectURL(blob); urls.push(u);
    return h('img', { class: cls, src: u, alt: '', loading: 'lazy', decoding: 'async' });
  }

  function addSheet() {
    const file = h('input', { type: 'file', accept: 'image/*', id: 'body-photo', class: 'body-file' });
    const prev = h('div', { class: 'body-preview', hidden: true });
    file.addEventListener('change', () => {
      prev.replaceChildren();
      const f = file.files?.[0];
      if (!f) { prev.hidden = true; return; }
      const u = URL.createObjectURL(f);
      const im = h('img', { src: u, alt: '' }); im.addEventListener('load', () => URL.revokeObjectURL(u), { once: true });
      prev.append(im); prev.hidden = false;
    });
    const fields = MEASURES.map((k) => numberField({ id: `body-m-${k}`, label: mName(k), unit: t('body.cm') }));
    const sh = openSheet({ title: t('body.add'), tall: true, content: h('div', { class: 'stack' },
      h('p', { class: 'row-sub', text: t('body.private') }),
      h('label', { class: 'btn btn-secondary btn-block body-pick', for: 'body-photo' }, icon('plus'), t('body.photo.pick')), file, prev,
      h('div', { class: 'section-label', text: t('body.measures') }),
      h('div', { class: 'stack', style: 'grid-template-columns:repeat(2,minmax(0,1fr))' }, fields),
      button({ label: t('common.save'), block: true, onClick: async () => {
        const m = {};
        for (const k of MEASURES) {
          const raw = document.getElementById(`body-m-${k}`)?.value.trim();
          if (!raw) continue;
          const v = cleanMeasure(raw);
          if (v == null) { showToast({ message: t('body.bad', { name: mName(k) }) }); return; }
          m[k] = v;
        }
        const f = file.files?.[0] ?? null;
        if (!f && !Object.keys(m).length) { showToast({ message: t('body.empty') }); return; }
        try { await addBodyEntry({ dateKey: todayKey(), m, file: f }); } catch { showToast({ message: t('body.failed') }); return; }
        sh.close(); showToast({ message: t('body.saved') }); draw();
      } })) });
  }

  function confirmDelete(entry) {
    const sh = openSheet({ title: t('body.delete.title'), content: h('div', { class: 'stack' },
      h('p', { class: 'row-sub', text: t('body.delete.body', { date: dayText(entry.dateKey) }) }),
      button({ label: t('body.delete'), variant: 'danger', block: true, onClick: async () => { await removeBodyEntry(entry.id); sh.close(); draw(); } }),
      button({ label: t('common.cancel'), variant: 'secondary', block: true, onClick: () => sh.close() })) });
  }

  async function draw() {
    const body = await loadBody();
    revoke();
    const pair = comparePair(body);
    const rows = [];
    for (const e of body.entries) {
      const d = deltas(body, e);
      rows.push(h('article', { class: 'body-entry', 'data-entry': e.id },
        e.photo ? await photoEl(e.id, 'body-thumb') : h('span', { class: 'body-thumb body-nophoto', 'aria-hidden': 'true' }, icon('calendar')),
        h('div', { class: 'body-entry-main' },
          h('div', { class: 'row-title', text: dayText(e.dateKey) }),
          h('div', { class: 'body-chips' }, Object.entries(e.m).map(([k, v]) => h('span', { class: 'body-chip' },
            `${mName(k)} `, h('b', { class: 'num', dir: 'ltr', text: `${formatNum(v, 1)} ${t('body.cm')}` }),
            d[k] != null && d[k] !== 0 ? h('i', { class: `body-delta ${d[k] > 0 ? 'up' : 'down'}`, dir: 'ltr', text: ` ${d[k] > 0 ? '+' : '−'}${formatNum(Math.abs(d[k]), 1)}` }) : null)))),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('body.delete'), onclick: () => confirmDelete(e) }, icon('trash'))));
    }
    root.replaceChildren(
      h('a', { class: 'back-link', href: '#/profile' }, icon('chevron', 'chev back-chev'), t('tab.profile')),
      h('header', { class: 'screen-head' }, h('h1', { text: t('body.title') })),
      h('p', { class: 'row-sub body-private', text: t('body.private') }),
      button({ label: t('body.add'), icon: 'plus', block: true, onClick: addSheet }),
      pair ? h('section', { class: 'card body-compare', 'data-compare': '1' },
        h('div', { class: 'row-title', text: t('body.compare') }),
        h('div', { class: 'body-compare-grid' },
          h('figure', {}, await photoEl(pair.before.id, 'body-big'), h('figcaption', { text: `${t('body.before')} · ${dayText(pair.before.dateKey)}` })),
          h('figure', {}, await photoEl(pair.after.id, 'body-big'), h('figcaption', { text: `${t('body.after')} · ${dayText(pair.after.dateKey)}` })))) : null,
      rows.length ? h('div', { class: 'body-list' }, rows) : emptyState({ icon: 'profile', title: t('body.empty.title'), body: t('body.empty.body') }));
  }
  draw();
  return root;
}
