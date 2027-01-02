// The emergency screen for wartime, OUR DESIGN (Elia 2.1: "a page like Updating, only for war").
// While WAR is true the app opens on this screen once per visit, with a way back into the app; Today keeps a small card.
// It gives no alerts and no safety instructions of its own: it points to the Home Front Command.
export const WAR = false;

/** The national emergency portal of the Home Front Command. */
export const WAR_SITE = 'https://www.oref.org.il/';

/** Emergency numbers (Jerusalem Post, 16.6.2025, jpost.com/israel-news/article-857905). */
export const WAR_PHONES = Object.freeze([['war.phone.hfc', '104'], ['war.phone.mda', '101'], ['war.phone.police', '100'], ['war.phone.fire', '102']]);

const SEEN = 'dg.war.seen';

/** True after "continue" was tapped in this visit; a new visit shows the screen again. */
export function warSeen(box) {
  try { return box?.getItem(SEEN) === '1'; } catch { return false; }
}
export function markWarSeen(box, seen = true) {
  try { if (seen) box?.setItem(SEEN, '1'); else box?.removeItem(SEEN); } catch { /* private mode: the screen simply shows again */ }
}
