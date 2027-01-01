// OUR OWN small inline-SVG icon set (24 grid, stroke based). No emoji, no icon fonts.
const P = {
  workout: '<path d="M3 9v6M6 6.5v11M18 6.5v11M21 9v6M6 12h12"/>',
  exercises: '<path d="M5 4.5h11a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11M9 8.5h6"/>',
  ranks: '<path d="M12 3l7 2.6v6c0 4.4-3 7.6-7 9.4-4-1.8-7-5-7-9.4v-6z"/><path d="M12 8.5v6M9.2 11.5L12 8.5l2.8 3"/>',
  shop: '<path d="M8 3.5h8M9 3.5c-.4 2-2.5 3-2.5 6.2C6.5 13 5 14 5 16.8 5 19 8 20.5 12 20.5s7-1.500 7-3.700c0-2.800-1.500-3.800-1.500-7.100 0-3.200-2.100-4.200-2.500-6.200"/><path d="M9.500 14.500h5"/>',
  profile: '<circle cx="12" cy="8.5" r="3.800"/><path d="M4.500 20c.8-3.700 3.800-5.700 7.500-5.700s6.700 2 7.500 5.700"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>',
  filter: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  more: '<circle cx="5" cy="12" r="1.600"/><circle cx="12" cy="12" r="1.600"/><circle cx="19" cy="12" r="1.600"/>',
  trash: '<path d="M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.600-5.900M4 4v4h4M12 8v4.500l3 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  coin: '<circle cx="12" cy="12" r="8.500"/><path d="M9 9.500h4.500a1.800 1.800 0 0 1 0 3.600H9.500m0 0H14a1.800 1.800 0 0 1 0 3.600H9m1-9.500v10"/>',
  crown: '<path d="M3.500 8l4.500 4 4-6.500 4 6.500 4.500-4-1.500 10h-14zM6.500 21h11"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1.500A3 3 0 0 0 8 10.500M16 6h3v1.500a3 3 0 0 1-3 3M12 13v4M9 20h6M10 17h4"/>',
  flame: '<path d="M12 3c1 3.500 5 5.500 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .3 1.500 1 2 2 2-.5-3 .5-5 1-8z"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  download: '<path d="M12 4v11M7.500 10.500L12 15l4.500-4.500M5 19.500h14"/>',
  upload: '<path d="M12 15V4M7.500 8.500L12 4l4.500 4.500M5 19.500h14"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.500 6.500l4 4"/>',
  bolt: '<path d="M13 2.500L5 13.500h6l-1 8 8-11h-6z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.500 2.600 3.800 5.600 3.800 9S14.500 18.400 12 21c-2.500-2.600-3.800-5.600-3.800-9S9.500 5.600 12 3z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.500M12 7.700v.1"/>',
  share: '<path d="M12 15V4M8.500 7.500L12 4l3.500 3.500M6 11H5.500A1.500 1.500 0 0 0 4 12.500v6A1.500 1.500 0 0 0 5.500 20h13a1.500 1.500 0 0 0 1.500-1.500v-6a1.500 1.500 0 0 0-1.500-1.500H18"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.500-4M4 5v3.500h3.500M4 13a8 8 0 0 0 14.500 4M20 19v-3.500h-3.500"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  stopwatch: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.5l2.500 2M9.500 3h5M12 3v3M18 7.500l1.500-1.500"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  chat: '<path d="M4.5 5h15v11H9.5l-5 4z"/>',
  progress: '<path d="M3 20h18M6 20v-4h12v4M8 16v-4h8v4M10 12V8h4v4"/>',
  shield: '<path d="M12 3l7 2.600v6c0 4.400-3 7.600-7 9.400-4-1.800-7-5-7-9.400v-6z"/>',
};

export function icon(name, cls = '') {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-width', '1.8');
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('aria-hidden', 'true');
  if (cls) el.setAttribute('class', cls);
  el.innerHTML = P[name] ?? '';
  return el;
}
