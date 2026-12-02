// "A new update is available" (v1.52, Elia + a friend's request). OUR DESIGN.
// The new version is downloaded in the background whenever there is internet (the service worker caches all of it while it
// installs), then the app says so: a notice and a card behind the bell on Today. Tapping "update now" switches to it at once,
// with or without internet, because everything it needs is already on the phone.
const listeners = new Set();
export const update = { reg: null, ready: false };

export const onUpdate = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export function setReady(reg) {
  update.reg = reg; update.ready = !!reg?.waiting;
  listeners.forEach((fn) => { try { fn(update); } catch { /* a listener must not break the others */ } });
}
/** Switches to the downloaded version (the page reloads when it takes over). -> false when nothing is waiting. */
export function applyUpdate() {
  const w = update.reg?.waiting;
  if (!w) return false;
  w.postMessage({ type: 'SKIP_WAITING' });
  return true;
}

const CHECK_EVERY_MS = 30 * 60 * 1000, MIN_GAP_MS = 60 * 1000; // v1.55: was 10 minutes, so a phone back in the app soon after a check could miss a release for up to 30 minutes (Elia, 02.12)
let lastCheck = 0;
/** Asks for a new version now and then while the app is open: every 30 minutes, when the internet comes back, when you return to the app. */
export function watchForUpdates(reg) {
  const check = (force = false) => {
    if (navigator.onLine === false || document.visibilityState !== 'visible') return;
    if (!force && Date.now() - lastCheck < MIN_GAP_MS) return;
    lastCheck = Date.now();
    reg.update().catch(() => { /* offline or the server is busy: next time */ });
  };
  setInterval(() => check(true), CHECK_EVERY_MS);
  window.addEventListener('online', () => check(true));
  document.addEventListener('visibilitychange', () => check(false));
}
