// Small pictures of the bars and handles, drawn by us (OUR DESIGN, 2026-12-23): stroke-only silhouettes on a 48x24 grid, in the text colour.
// Not photos and not anyone's logo. Cable attachments hang from a short cable line; free-weight bars are drawn from the side with plate sleeves.
const S = (body) => `<svg viewBox="0 0 48 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
const SLEEVES = '<path d="M4 7v10M8 9v6M44 7v10M40 9v6"/>';
const CABLE = '<path d="M24 1.500v5"/>';
const ICONS = {
  'fw-olympic': `${SLEEVES}<path d="M2 12h44"/>`,
  'fw-ez': `${SLEEVES}<path d="M2 12h10l3-4 4 8 4-8 4 8 3-4h14"/>`,
  'fw-hex': '<path d="M2 12h8M38 12h8"/><path d="M16 6h16l6 6-6 6H16l-6-6z"/><path d="M13 12h22"/>',
  'fw-swiss': `${SLEEVES}<path d="M2 12h44M14 7.500h20M14 16.500h20M14 7.500v9M24 7.500v9M34 7.500v9"/>`,
  'fw-safety': `${SLEEVES}<path d="M2 12h10M36 12h10"/><path d="M12 9.500h24a1.500 1.500 0 0 1 1.500 1.500v2a1.500 1.500 0 0 1-1.500 1.500H12a1.500 1.500 0 0 1-1.500-1.500v-2A1.500 1.500 0 0 1 12 9.500z"/><path d="M16 14.500v6M32 14.500v6"/>`,
  'fw-cambered': `${SLEEVES}<path d="M2 12h10c3 0 5-5 12-5s9 5 12 5h10"/>`,
  'fw-duffalo': `${SLEEVES}<path d="M2 12h10l8-5h8l8 5h10"/>`,
  'cb-rope': `${CABLE}<path d="M24 6.500v4M24 10.500c-5 0-8 3-8 6M24 10.500c5 0 8 3 8 6"/><circle cx="16" cy="19" r="2.200"/><circle cx="32" cy="19" r="2.200"/>`,
  'cb-straight': `${CABLE}<path d="M24 6.500v5M12 14h24"/><path d="M12 11.500v5M36 11.500v5"/>`,
  'cb-ez': `${CABLE}<path d="M24 6.500v5M10 15l5-3.500 5 5 4-5 4 5 5-5 5 3.500"/>`,
  'cb-v': `${CABLE}<path d="M24 6.500v4M24 10.500L12 20M24 10.500L36 20"/>`,
  'cb-single': `${CABLE}<path d="M24 6.500v4"/><path d="M24 10.500c-6 0-9 2-9 5.500s3 5.500 9 5.500 9-2 9-5.500-3-5.500-9-5.500z"/>`,
  'cb-wide': `${CABLE}<path d="M24 6.500v3M24 9.500L5 11.500M24 9.500l19 2"/><path d="M5 11.500V19M43 11.500V19"/>`,
  'cb-neutral': `${CABLE}<path d="M24 6.500v3M24 9.500L9 11.500M24 9.500l15 2M9 11.500h30"/><path d="M13 11.500v8M35 11.500v8"/><path d="M13 19.500h-3.500M35 19.500h3.500"/>`,
  'cb-vtri': `${CABLE}<path d="M24 6.500v4M24 10.500L9 15.500M24 10.500l15 5"/><path d="M9 15.500v5M39 15.500v5"/>`,
  'cb-multi': `${CABLE}<path d="M24 6.500v3.500"/><path d="M12 10h24v11H12z"/><path d="M12 15.500h24M24 10v11"/>`,
  'cb-ankle': `${CABLE}<path d="M24 6.500v4"/><rect x="21" y="10.500" width="6" height="3.500" rx="1.200"/><ellipse cx="24" cy="18" rx="12" ry="4"/><path d="M12 18v0"/>`,
};

/** A small picture of a bar, as an element (a span you can put in a chip or a row). null for an unknown bar. */
export function barIcon(id, cls = 'bar-ico') {
  if (typeof id !== 'string' || !Object.hasOwn(ICONS, id)) return null;
  const el = document.createElement('span');
  el.className = cls;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = S(ICONS[id]);
  return el;
}
export const ICON_IDS = Object.keys(ICONS);
