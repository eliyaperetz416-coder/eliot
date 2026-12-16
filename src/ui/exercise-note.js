// The note that belongs to an exercise ("seat at 4", "narrow grip"): shown every time you do it, in every workout. OUR DESIGN.
import { h } from './dom.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { NOTE_MAX } from '../core/notes.mjs';
import { button, openSheet } from './components.js';
import { noteOf, saveNote } from './store.js';

const nameOf = (ex) => (getLanguage() === 'he' ? ex.nameHe : ex.nameEn);

/** A text box for the note of one exercise; it saves as you type. */
export function noteBox(ex, onSaved) {
  const box = h('textarea', { class: 'notes-input', rows: 2, maxlength: NOTE_MAX, placeholder: t('exnote.ph'), 'aria-label': t('exnote.title') }, noteOf(ex.id));
  let timer = null;
  const flush = () => { clearTimeout(timer); if (box.value === noteOf(ex.id)) return; saveNote(ex.id, box.value).then(() => onSaved?.()); };
  box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(flush, 400); });
  box.addEventListener('change', flush);
  box.addEventListener('blur', flush);
  return box;
}

/** A sheet to write or change the note; onDone runs when it closes. */
export function openNoteSheet(ex, onDone) {
  const box = noteBox(ex);
  const sh = openSheet({ title: `${t('exnote.title')} · ${nameOf(ex)}`, content: h('div', { class: 'stack' },
    h('p', { class: 'row-sub', text: t('exnote.hint') }), box,
    button({ label: t('common.done'), block: true, onClick: async () => { await saveNote(ex.id, box.value); sh.close(); onDone?.(); } })) });
  return sh;
}
