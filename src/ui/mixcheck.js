import { BUILD } from '../build.js';
import { isMixed } from '../core/mixcheck.mjs';

const KEY = 'dg.mixReload';

/** Called once, when the app opens and before anything is read or drawn, so there is nothing on screen to lose (an open
 *  workout is saved on the phone after every change and comes back). Reloads once when the code and the styles are from
 *  different builds. It never loops: one try per app session, and no try at all when that cannot be remembered. */
export function reloadIfMixed() {
  const style = getComputedStyle(document.documentElement).getPropertyValue('--dg-build').replace(/["'\s]/g, '');
  if (!isMixed(BUILD, style)) return false;
  try {
    if (sessionStorage.getItem(KEY)) return false;
    sessionStorage.setItem(KEY, '1');
    if (sessionStorage.getItem(KEY) !== '1') return false;
  } catch { return false; }
  location.reload();
  return true;
}
