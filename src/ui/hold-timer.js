// Stopwatch for holds (OUR DESIGN, Elia 1.1): plank and the like. To remove: this file and its preload line, its button in
// src/ui/live.js, holdPhase() in src/core/timer.mjs and the CSS block.
import { h } from './dom.js';
import { t } from '../core/i18n.mjs';
import { holdPhase, formatClock } from '../core/timer.mjs';
import { getSettings } from './storage.js';
import { beep, unlockAudio, skipRest } from './rest-timer.js';

/** Full screen, so it reads from the floor. onDone(seconds) is called only when a running stopwatch is stopped. */
export function openHold(name, onDone) {
  unlockAudio(); // from the tap: iOS only plays a sound that a touch started
  const startedAt = Date.now();
  let running = false, tick = null;
  const state = h('p', { class: 'hold-state', role: 'status' });
  const big = h('p', { class: 'hold-big display num', dir: 'ltr', 'aria-live': 'off' });
  const close = () => { clearInterval(tick); window.removeEventListener('hashchange', close); el.remove(); };
  const stop = h('button', { class: 'btn btn-primary hold-stop', type: 'button', onclick: () => { const { sec } = holdPhase(startedAt, Date.now()); close(); if (sec > 0) onDone(sec); } }, t('hold.stop'));
  const cancel = h('button', { class: 'btn btn-ghost hold-cancel', type: 'button', onclick: close }, t('common.cancel'));
  const el = h('div', { class: 'hold', role: 'dialog', 'aria-modal': 'true', 'aria-label': name, onkeydown: (e) => { if (e.key === 'Escape') close(); } },
    h('p', { class: 'hold-name', text: name }), state, big, stop, cancel);
  const paint = () => {
    const { ready, sec } = holdPhase(startedAt, Date.now());
    big.textContent = ready ? String(ready) : formatClock(sec);
    if (!ready && !running) { // go: the rest is over, and a sound for a phone lying on the floor
      running = true; skipRest();
      if (getSettings().restSound !== false) beep();
    }
    const text = t(ready ? 'hold.ready' : 'hold.running');
    if (state.textContent !== text) state.textContent = text;
    stop.style.visibility = ready ? 'hidden' : 'visible';
  };
  window.addEventListener('hashchange', close); // the back gesture leaves the workout: nothing is recorded
  document.body.append(el);
  paint();
  tick = setInterval(paint, 100);
  cancel.focus();
}
