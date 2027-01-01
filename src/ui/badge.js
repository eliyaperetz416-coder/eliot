// The number of unread crew messages on the app icon (OUR DESIGN, Elia 1.1). It needs the app on the home screen and
// notifications allowed (iPhone 16.4+, https://webkit.org/blog/14112/badging-for-home-screen-web-apps/); elsewhere nothing happens.
// sw.js counts the messages that arrive while the app is closed, in the same cache entry.
export function setBadge(n) {
  if (typeof navigator === 'undefined' || typeof navigator.setAppBadge !== 'function') return;
  globalThis.caches?.open('dg-badge').then((c) => c.put('dg-badge-count', new Response(String(n)))).catch(() => {});
  (n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}
