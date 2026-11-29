// Rank-up celebrations and streak-flame styles from the drachma shop (v1.52, a friend's request). OUR DESIGN.
// Pure CSS particles (no files, no libraries). Reduced motion: nothing moves, the rank-up screen stays as it is.
import { h } from './dom.js';
import { store } from './store.js';

const reducedMotion = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const css = (o) => Object.entries(o).map(([k, v]) => `${k}:${v}`).join(';');

const CONFETTI = ['#ff5577', '#ffc43d', '#4fe3d0', '#5aa2ff', '#b46bff', '#7df9ff'];

const STYLES = {
  cb_confetti: (host) => {
    for (let i = 0; i < 70; i++) host.append(h('span', { class: 'cb cb-confetti', style: css({ left: `${rnd(0, 100)}%`, background: pick(CONFETTI), 'animation-delay': `${rnd(0, 1.6).toFixed(2)}s`, 'animation-duration': `${rnd(2.4, 4).toFixed(2)}s`, '--spin': `${Math.round(rnd(-720, 720))}deg`, '--drift': `${Math.round(rnd(-60, 60))}px` }) }));
  },
  cb_sparkle: (host) => {
    for (let i = 0; i < 40; i++) host.append(h('span', { class: 'cb cb-spark', style: css({ left: `${rnd(5, 95)}%`, top: `${rnd(8, 85)}%`, 'animation-delay': `${rnd(0, 2).toFixed(2)}s`, '--s': rnd(0.6, 1.4).toFixed(2) }) }));
  },
  cb_fireworks: (host) => {
    for (let b = 0; b < 6; b++) {
      const burst = h('span', { class: 'cb cb-burst', style: css({ left: `${rnd(12, 88)}%`, top: `${rnd(10, 55)}%`, 'animation-delay': `${(b * 0.45).toFixed(2)}s`, '--c': pick(CONFETTI) }) });
      for (let i = 0; i < 14; i++) burst.append(h('i', { style: css({ '--a': `${Math.round((360 / 14) * i)}deg`, 'animation-delay': `${(b * 0.45).toFixed(2)}s` }) }));
      host.append(burst);
    }
  },
  cb_thunder: (host) => {
    host.append(h('span', { class: 'cb cb-flash' }));
    for (let i = 0; i < 4; i++) host.append(h('span', { class: 'cb cb-bolt', style: css({ left: `${rnd(8, 88)}%`, 'animation-delay': `${(0.15 + i * 0.5).toFixed(2)}s`, transform: `scaleX(${pick([1, -1])})` }) }));
  },
  cb_olympus: (host) => {
    host.append(h('span', { class: 'cb cb-pillar' }), h('span', { class: 'cb cb-laurel' }));
    for (let i = 0; i < 60; i++) host.append(h('span', { class: 'cb cb-rise', style: css({ left: `${rnd(30, 70)}%`, 'animation-delay': `${rnd(0, 2.5).toFixed(2)}s`, 'animation-duration': `${rnd(2.2, 3.6).toFixed(2)}s`, '--drift': `${Math.round(rnd(-80, 80))}px` }) }));
  },
};

/** Adds the equipped (or given) celebration to the rank-up overlay. */
export function celebrate(host, id = store.game?.inventory?.equipped?.celebration) {
  if (!id || !STYLES[id] || reducedMotion()) return;
  const layer = h('div', { class: 'cb-layer', 'aria-hidden': 'true' });
  STYLES[id](layer);
  host.append(layer);
}

/** The class for the streak flame: the equipped style, or none (the classic orange flame). */
export function flameClass(id = store.game?.inventory?.equipped?.flame) {
  return /^fl_[a-z]+$/.test(id ?? '') ? `flame-skin ${id.replace('_', '-')}` : '';
}
