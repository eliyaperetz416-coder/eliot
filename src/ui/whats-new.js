// "What's new" (OUR DESIGN, Elia 27.11, launch day): a card behind the bell on Today for everyone, with a button that
// lists the updates; the same list is the last catch-up screen for a phone that moved its data to the account.
// v1.56 (Elia 06.12): every release has its own entry in src/data/news.json (newest first, its "v" is the app version), so
// the card always shows what changed in the LATEST update, not only in a big one. The bell shows a dot until the newest
// entry was seen once. A unit test makes sure the newest entry is the app's own version.
import { h } from './dom.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { button, openSheet } from './components.js';
import { dbGet, dbPut } from './db.js';

let news = [];
let seen = true;
const latest = () => news[0] ?? null;
/** The texts of one news entry in the app's language. */
export const newsItems = (entry) => (entry ? (getLanguage() === 'he' ? entry.he : entry.en) ?? [] : []);

/** Call once at start (before the first render). */
export async function loadNews() {
  news = await fetch('src/data/news.json').then((r) => r.json()).catch(() => []);
  if (!Array.isArray(news)) news = [];
  seen = !latest() || (await dbGet('kv', 'news-seen').catch(() => null)) === latest().v;
}
export const newsUnseen = () => !seen;
export function markNewsSeen() {
  if (seen) return;
  seen = true;
  if (latest()) dbPut('kv', latest().v, 'news-seen').catch(() => {});
  document.querySelectorAll('.today-bell .bell-dot').forEach((d) => d.remove()); // the bell on Today, without a re-render
}

const itemList = (entry, cls = '') => h('ol', { class: `tour-list news-list ${cls}`.trim() },
  newsItems(entry).map((text, i) => h('li', {}, h('span', { class: 'tour-n display', text: String(i + 1) }), h('span', { text }))));

/** Every update, newest first, each under its version. */
export function newsList() {
  return h('div', { class: 'stack news-all' }, news.map((entry) => h('section', { class: 'news-version' },
    h('div', { class: 'section-label', text: t('update.version', { v: entry.v }) }), itemList(entry))));
}

export function openNewsSheet() {
  markNewsSeen();
  const sh = openSheet({ title: t('news.title'), tall: true, content: h('div', { class: 'stack' }, newsList(),
    button({ label: t('common.close'), variant: 'ghost', block: true, onClick: () => sh.close() })) });
  return sh;
}

/** The card behind the bell: what changed in the latest update, and a button to all of them. */
export function newsCard(close) {
  if (!latest()) return null;
  return h('section', { class: `card news-card${seen ? '' : ' card-accent'}` },
    h('div', { class: 'row-title', text: t('news.card.title', { v: latest().v }) }),
    itemList(latest(), 'news-latest'),
    button({ label: t('news.more'), variant: 'secondary', block: true, onClick: () => { close(); openNewsSheet(); } }));
}

/** The list for an update that is downloaded but not installed yet (its entry comes from the waiting version). */
export const pendingList = (entry) => (newsItems(entry).length ? itemList(entry, 'news-pending') : null);
