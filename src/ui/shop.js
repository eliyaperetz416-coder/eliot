// Shop tab: drachma balance, consumables (restores, XP Shake) and procedurally drawn cosmetics.
import { h } from './dom.js';
import { flameClass } from './celebrations.js';
import { openRankUp } from './post-ui.js';
import { tierFor } from '../core/ranks.mjs';

/** A look at a rank-up celebration on your current rank (nothing is counted or saved). */
function previewCelebration(id) {
  const rating = store.overall?.pending ? 1 : Math.max(1, store.overall?.rating ?? 1);
  openRankUp({ change: { kind: 'up', to: tierFor(rating) }, before: rating, after: rating, preview: id });
}
import { icon } from './icons.js';
import { t } from '../core/i18n.mjs';
import { purchase, toggleEquip, activateShake, activateBoost, refundItem, returnsLeft } from '../core/shop.mjs';
import { dbGet, dbPut } from './db.js';
import { crew, recordReturn } from './crew-state.js';
import { errorKey } from '../core/crew.mjs';
import { view } from '../core/streak.mjs';
import { button, showToast, backLink, openSheet, segmented } from './components.js';
import { data } from './data.js';
import { store, saveGame, todayKey } from './store.js';
import { emblem } from './emblem.js';
import { drawPreview } from './cosmetics.js';
import { itemName, itemDesc } from './game-ui.js';
import { formatNum } from './format.js';
import { playSound } from './sounds.js';

let emblemImg = null;
async function sampleEmblem() {
  if (emblemImg) return emblemImg;
  const svg = emblem({ tier: 'gold', divisionIndex: 3, size: 160 }).querySelector('svg');
  const xml = new XMLSerializer().serializeToString(svg);
  emblemImg = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`; });
  return emblemImg;
}

/* The previews are painted only when they come into view, one per frame (OUR DESIGN, round 7): painting all of them at
   once held the screen for ~0.3 s every time the shop opened. */
let paintObs = null;
const paintQueue = [];
function paintNext() {
  const job = paintQueue.shift(); if (!job) return;
  sampleEmblem().then((img) => drawPreview(job.canvas, job.c, img)).catch(() => drawPreview(job.canvas, job.c, null)).then(() => job.canvas.classList.add('painted'))
    .finally(() => (paintQueue.length ? requestAnimationFrame(paintNext) : null));
}
function paintLater(canvas, c) {
  const go = () => { paintQueue.push({ canvas, c }); if (paintQueue.length === 1) requestAnimationFrame(paintNext); };
  if (!('IntersectionObserver' in window)) { go(); return; }
  paintObs ??= new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { paintObs.unobserve(e.target); e.target._paint?.(); } }, { rootMargin: '200px' });
  canvas._paint = go; paintObs.observe(canvas);
}

let shopTab = 'boosts'; // kept while the app is open, so coming back from a rank-up preview lands on the same tab
export function shopScreen() {
  const root = h('main', { class: 'screen' });
  const shop = data().shop;
  async function act(fn, okMsg) { const r = fn(store.game); if (!r.ok) { showToast({ message: t(`shop.err.${r.error ?? 'generic'}`) }); return; } await saveGame(r.game); if (okMsg) showToast({ message: okMsg(r) }); draw(); }

  function draw() {
    const g = store.game, inv = g.inventory;
    const broken = view(g.streak, todayKey()).broken;
    const consumables = shop.consumables.map((c) => {
      const owned = inv[c.id];
      const shakeActive = c.id === 'xpshake' && inv.shakeActive;
      const boostActive = c.id === 'dboost' && inv.boostActive;
      return h('div', { class: 'row shop-row' },
        h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: itemName(c) }), h('span', { class: 'row-sub', text: itemDesc(c) }),
          h('span', { class: 'row-sub num', text: t('shop.owned', { n: owned }) + (shakeActive ? ` · ${t('shop.shakeActive')}` : '') + (boostActive ? ` · ${t('shop.boostActive')}` : '') }),
          shakeActive || boostActive ? h('span', { class: 'row-sub', text: t('shop.oneAtATime') }) : null),
        h('div', { class: 'shop-actions' },
          c.id === 'dboost' && owned > 0 && !inv.boostActive ? button({ label: t('shop.activate'), variant: 'secondary', onClick: () => act(activateBoost, () => t('shop.boostOn')) }) : null,
          c.id === 'xpshake' && owned > 0 && !inv.shakeActive ? button({ label: t('shop.activate'), variant: 'secondary', onClick: () => act(activateShake, () => t('shop.shakeOn')) }) : null,
          // already on (Elia 27.11: with no button to press he kept buying more): say so where the button would be
          shakeActive || boostActive ? h('span', { class: 'shop-on', text: t('shop.activeNow') }) : null,
          button({ label: `${c.price}`, icon: 'coin', variant: g.drachmas >= c.price ? 'primary' : 'secondary', disabled: g.drachmas < c.price, onClick: () => act((gm) => purchase(gm, shop, c.id), () => t('shop.bought', { name: itemName(c) })) })));
    });
    const tiles = (kind) => h('div', { class: 'cosmetic-grid' }, shop.cosmetics.filter((c) => c.kind === kind).map((c) => {
      const owned = inv.owned.includes(c.id), eq = inv.equipped[kind] === c.id;
      const canvas = h('canvas', { width: 240, height: 300, class: 'cosmetic-canvas', role: 'img', 'aria-label': itemName(c) });
      paintLater(canvas, c);
      return h('div', { class: `cosmetic${eq ? ' equipped' : ''}` }, canvas,
        h('div', { class: 'cosmetic-name', text: itemName(c) }), h('div', { class: 'row-sub', text: itemDesc(c) }),
        owned ? h('div', { class: 'stack' }, button({ label: eq ? t('shop.equipped') : t('shop.equip'), variant: eq ? 'secondary' : 'primary', block: true, onClick: () => act((gm) => toggleEquip(gm, shop, c.id)) }), returnBtn(c))
          : button({ label: `${c.price}`, icon: 'coin', variant: g.drachmas >= c.price ? 'primary' : 'secondary', block: true, disabled: g.drachmas < c.price, onClick: () => act((gm) => purchase(gm, shop, c.id), () => t('shop.bought', { name: itemName(c) })) }));
    }));
    /** Return an owned item for its full price (a mistaken purchase, or someone else used your phone). Two returns a month (OUR DESIGN);
     *  crew members are counted on the server, so clearing the phone does not reset it. */
    const returnItem = async (c) => {
      const log = (await dbGet('kv', 'returns').catch(() => null)) ?? [];
      const left = returnsLeft(log, Date.now(), crew.local ? crew.returnsUsed : 0);
      const sh = openSheet({ title: t('shop.return'), content: h('div', { class: 'stack' }, h('p', { text: t('shop.return.body', { name: itemName(c), n: c.price }) }),
        h('p', { class: 'row-sub', text: left > 0 ? t('shop.return.left', { n: left }) : t('shop.return.none') }),
        left > 0 ? button({ label: t('shop.return.go', { n: c.price }), variant: 'primary', block: true, onClick: async () => {
          try { if (crew.local) await recordReturn(); } catch (e) { sh.close(); showToast({ message: t(errorKey(e) === 'return_limit' ? 'shop.return.none' : `crew.err.${errorKey(e)}`) }); return; }
          await dbPut('kv', [...log, Date.now()].slice(-20), 'returns').catch(() => {});
          sh.close(); await act((gm) => refundItem(gm, shop, c.id), (r) => t('shop.returned', { n: r.refund }));
        } }) : null,
        button({ label: t('common.cancel'), variant: 'ghost', block: true, onClick: () => sh.close() })) });
    };
    const returnBtn = (c) => button({ label: t('shop.return'), variant: 'ghost', onClick: () => returnItem(c) });
    let ac; // one audio context for sound previews (created by the tap)
    const buyOrEquip = (c, owned, eq) => (owned ? button({ label: eq ? t('shop.equipped') : t('shop.equip'), variant: eq ? 'secondary' : 'primary', onClick: () => act((gm) => toggleEquip(gm, shop, c.id)) })
      : button({ label: `${c.price}`, icon: 'coin', variant: g.drachmas >= c.price ? 'primary' : 'secondary', disabled: g.drachmas < c.price, onClick: () => act((gm) => purchase(gm, shop, c.id), () => t('shop.bought', { name: itemName(c) })) }));
    // themes, titles and sounds are rows: a swatch, a title or a play button on the left
    const rows = (kind) => h('div', { class: 'list' }, shop.cosmetics.filter((c) => c.kind === kind).map((c) => {
      const owned = inv.owned.includes(c.id), eq = inv.equipped[kind] === c.id;
      const lead = kind === 'theme' ? h('span', { class: 'swatch-dot', style: `background:${c.hex}`, 'aria-hidden': 'true' })
        : kind === 'sound' ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': `${t('shop.preview')}: ${itemName(c)}`, onclick: () => { try { ac ??= new (window.AudioContext || window.webkitAudioContext)(); ac.resume?.(); playSound(ac, c.sound); } catch { /* no audio */ } } }, icon('bolt'))
        : kind === 'celebration' ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': `${t('shop.look')}: ${itemName(c)}`, onclick: () => previewCelebration(c.id) }, icon('bolt'))
        : kind === 'flame' ? h('span', { class: 'shop-flame', 'aria-hidden': 'true' }, icon('flame', flameClass(c.id))) : null;
      return h('div', { class: `row shop-row${eq ? ' equipped' : ''}` }, lead,
        h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: itemName(c) }), h('span', { class: 'row-sub', text: itemDesc(c) })),
        h('div', { class: 'shop-actions' }, buyOrEquip(c, owned, eq), owned ? returnBtn(c) : null));
    }));
    root.replaceChildren(
      backLink('#/profile', t('tab.profile')),
      h('header', { class: 'screen-head' }, icon('bolt', 'mark'), h('h1', { text: t('shop.title') })),
      h('section', { class: 'card card-accent wallet screen-hero' }, icon('coin', 'coin-icon'), h('div', {}, h('div', { class: 'display wallet-n num', text: formatNum(g.drachmas, 0) }), h('div', { class: 'row-sub', text: t('game.drachmas') }))),
      broken ? h('p', { class: 'row-sub warn', text: t('shop.brokenHint', { n: broken.lostLength }) }) : null,
      // OUR DESIGN (simplify round, Elia 17.12): three tabs instead of one long page of ten sections.
      segmented({ label: t('shop.title'), value: shopTab, onChange: (v) => { shopTab = v; draw(); }, options: [{ value: 'boosts', label: t('shop.tab.boosts') }, { value: 'look', label: t('shop.tab.look') }, { value: 'extras', label: t('shop.tab.extras') }] }),
      ...(shopTab === 'boosts' ? [
        h('div', { class: 'section-label', text: t('shop.consumables') }), h('div', { class: 'list' }, consumables),
        h('p', { class: 'row-sub', style: 'padding-block-start:8px', text: t('shop.restoreHint') })]
        : shopTab === 'look' ? [
          h('div', { class: 'section-label', text: t('shop.themes') }), rows('theme'),
          h('div', { class: 'section-label', text: t('shop.flames') }), rows('flame'),
          h('div', { class: 'section-label', text: t('shop.backgrounds') }), tiles('background'),
          h('div', { class: 'section-label', text: t('shop.frames') }), tiles('frame'),
          h('div', { class: 'section-label', text: t('shop.effects') }), tiles('effect')]
          : [
            h('div', { class: 'section-label', text: t('shop.titles') }), rows('title'),
            h('div', { class: 'section-label', text: t('shop.sounds') }), rows('sound'),
            h('div', { class: 'section-label', text: t('shop.celebrations') }), rows('celebration')]),
      h('p', { class: 'row-sub', style: 'padding-block-start:12px', text: t('shop.cosmeticsOnly') }));
  }
  draw();
  return root;
}
