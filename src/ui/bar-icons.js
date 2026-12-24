// Pictures of the bars and handles (OUR DESIGN, 2026-12-24): renders of our own 3D models, see scripts/render-bar-art.mjs.
// Not photos and not anyone's logo. One transparent 480x320 webp per bar in assets/bars/, kept on the phone for offline use.
import { BARS } from '../core/bars.mjs';

export const ICON_IDS = BARS.map((b) => b.id);
const KNOWN = new Set(ICON_IDS);
export const barArt = (id) => `assets/bars/${id}.webp`;

/** A picture of a bar, as an element (a span you can put in a chip or a card). null for an unknown bar. */
export function barIcon(id, cls = 'bar-ico') {
  if (typeof id !== 'string' || !KNOWN.has(id)) return null;
  const el = document.createElement('span');
  el.className = cls;
  el.setAttribute('aria-hidden', 'true');
  const img = document.createElement('img');
  img.src = barArt(id); img.alt = ''; img.width = 480; img.height = 320; img.decoding = 'async'; img.draggable = false;
  el.append(img);
  return el;
}
