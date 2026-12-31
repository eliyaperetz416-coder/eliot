// "New in the app" (OUR DESIGN). Every release has its own entry in src/data/news.json (newest first, its "v" is the app version,
// Elia 06.12; a unit test makes sure the newest entry is the app's own version). Elia 31.12: the bell shows a card only when
// something was really added: an entry marked "quiet" (security fixes only) shows no card and no dot after it is installed.
// The card is gone once it was seen, and there is no list of past updates any more. An entry may carry "go", an in-app route
// for its "Try it" button.
import { h } from './dom.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { button } from './components.js';
import { dbGet, dbPut } from './db.js';

let news = [];
let seen = true;
const order = (v) => String(v ?? '').split('.').reduce((a, x) => a * 1000 + (Number(x) || 0), 0);
/** The newest entry that has something new to show. */
const card = () => news.find((e) => !e.quiet) ?? null;
/** The texts of one news entry in the app's language. */
export const newsItems = (entry) => (entry ? (getLanguage() === 'he' ? entry.he : entry.en) ?? [] : []);

/** Call once at start (before the first render). */
export async function loadNews() {
  news = await fetch('src/data/news.json').then((r) => r.json()).catch(() => []);
  if (!Array.isArray(news)) news = [];
  const last = await dbGet('kv', 'news-seen').catch(() => null); // the newest version whose card was seen
  seen = !card() || (!!last && order(last) >= order(card().v));
}
export const newsUnseen = () => !seen;
export function markNewsSeen() {
  if (seen) return;
  seen = true;
  if (news[0]) dbPut('kv', news[0].v, 'news-seen').catch(() => {});
  document.querySelectorAll('.today-bell .bell-dot').forEach((d) => d.remove()); // the bell on Today, without a re-render
}

// OUR DESIGN (Elia 10.12): each update reads as one short paragraph, not a numbered list
const itemList = (entry, cls = '') => h('p', { class: `news-list news-text ${cls}`.trim(), text: newsItems(entry).join(' ') });

/** The card behind the bell, until it was seen once. onClose: "Got it". onGo: "Try it" (when the entry names a screen). */
export function newsCard({ onGo, onClose }) {
  if (seen || !card()) return null;
  const go = /^#\/[\w\-\/?=&.]*$/.test(card().go ?? '') ? card().go : null; // only in-app routes
  const el = h('section', { class: 'card card-accent stack news-card' },
    h('div', { class: 'row-title', text: t('news.card.title') }),
    itemList(card(), 'news-latest'),
    go ? button({ label: t('news.try'), variant: 'secondary', block: true, onClick: () => onGo(go) }) : null,
    button({ label: t('news.ok'), variant: 'ghost', block: true, onClick: () => { el.remove(); onClose?.(); } }));
  return el;
}

/** The list for an update that is downloaded but not installed yet (its entry comes from the waiting version). */
export const pendingList = (entry) => (newsItems(entry).length ? itemList(entry, 'news-pending') : null);
