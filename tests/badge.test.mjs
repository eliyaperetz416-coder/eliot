// The number on the app icon (Elia 1.1): the app sets it from the unread count, sw.js adds one for a crew message while closed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function worker({ badge = true } = {}) {
  const handlers = {}, store = new Map(), shown = [], counts = [];
  const cache = { match: async (k) => (store.has(k) ? new Response(store.get(k)) : undefined), put: async (k, r) => { store.set(k, await r.text()); } };
  const self = {
    registration: { scope: 'https://demigod.test/', showNotification: async (title) => { shown.push(title); } },
    navigator: badge ? { setAppBadge: async (n) => { counts.push(n); } } : {},
    addEventListener: (k, fn) => { handlers[k] = fn; },
  };
  vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), { self, caches: { open: async () => cache }, URL, Response, location: new URL('https://demigod.test/sw.js') });
  const push = async (data) => { let p; handlers.push({ data: { json: () => data }, waitUntil: (x) => { p = x; } }); await p; };
  return { push, shown, counts };
}

test('each crew message that arrives adds one to the number on the icon', async () => {
  const w = worker();
  await Promise.all([w.push({ title: 'a', tag: 'crew-1' }), w.push({ title: 'b', tag: 'crew-1' })]);
  assert.deepEqual(w.counts, [1, 2]);
  assert.equal(w.shown.length, 2);
});

test('rest and morning alerts do not change the number', async () => {
  const w = worker();
  await w.push({ title: 'rest', tag: 'rest' });
  await w.push({ title: 'morning', tag: 'morning' });
  assert.deepEqual(w.counts, []);
  assert.equal(w.shown.length, 2);
});

test('a phone without icon numbers still gets the notification', async () => {
  const w = worker({ badge: false });
  await w.push({ title: 'a', tag: 'crew-1' });
  assert.equal(w.shown.length, 1);
});
