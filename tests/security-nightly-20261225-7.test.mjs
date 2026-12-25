// The real src/ui/push.js with its imports replaced, against a one-row copy of user_push that applies the PATCH filters.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const g = globalThis;
const A = 'https://web.push.apple.com/A?x=a%3D&y=+', B = 'https://fcm.googleapis.com/B';
const stubs = `
const getSession = async () => ({ user: { id: 'u' } }), getSettings = () => globalThis.cfg, store = {}, planText = () => '';
const morningMessages = () => [], minuteOf = () => 480, t = (k) => k, vapidKey = async () => '', base64UrlToBytes = () => null;
const authFetch = async (url, o) => globalThis.server(url, o);
`;
const src = stubs + readFileSync(new URL('../src/ui/push.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '');

let row, alarm, endpoint, loads = 0;
const sub = () => ({ endpoint, toJSON: () => ({ endpoint }) });
g.server = async (url, o) => {
  const u = new URL(url, 'http://x'), body = o.body && JSON.parse(o.body);
  if (u.pathname.endsWith('rest_alarms')) { alarm = o.method === 'DELETE' ? null : body; return { ok: true }; }
  if (o.method === 'POST') { row = { ...row, ...body }; return { ok: true }; }
  const hit = [...u.searchParams].every(([k, v]) => k === 'user_id' || k === 'select' || (k === 'sub->>endpoint' ? v === `eq.${row.sub.endpoint}` : v === 'is.false' && row[k] === false));
  if (hit) Object.assign(row, body);
  return { ok: true, json: async () => (hit ? [{ user_id: 'u' }] : []) };
};
const registration = { pushManager: { getSubscription: async () => (endpoint ? sub() : null) } };
Object.defineProperty(g, 'navigator', { configurable: true, value: { serviceWorker: { getRegistration: async () => registration, ready: Promise.resolve(registration) } } });
g.window = { PushManager: 1, Notification: 1 };
g.Notification = { permission: 'granted' };
/** A fresh app start on the phone with this push address. */
const open = (ep) => { endpoint = ep; return import(`data:text/javascript,${encodeURIComponent(src)}#${++loads}`); };
const start = (extra) => { g.cfg = { restPush: true, morningReminder: true }; row = { sub: { endpoint: A }, morning_on: true, rest_enabled: true, ...extra }; };

test('after A signs out, B opening the app never switches the reminders on for A', async () => {
  start();
  await (await open(A)).pauseAccountPush();
  assert.deepEqual([row.morning_on, row.rest_enabled], [false, false]);
  await (await open(B)).syncMorning();
  assert.deepEqual([row.sub.endpoint, row.morning_on, row.rest_enabled], [B, true, false]); // the morning reminder moved to B
  row = { ...row, sub: { endpoint: A }, morning_on: false };
  g.Notification.permission = 'default';
  for (const ep of [null, B]) { const p = await open(ep); await p.syncMorning(); await p.saveAccountPush(); }
  g.Notification.permission = 'granted';
  assert.equal(row.morning_on, false); // B cannot get notifications: nothing is switched on
  const p = await open(B);
  await p.setRestPush(true);
  assert.equal(row.rest_enabled, false);
  await p.scheduleRestAlarm(Date.now() + 60000, 'a', 'b'); // the rest start claims the row
  assert.deepEqual([row.sub.endpoint, row.rest_enabled], [B, true]);
});
test('one phone: signing in again turns the morning reminder back on', async () => {
  start();
  await (await open(A)).pauseAccountPush();
  await (await open(A)).syncMorning();
  assert.deepEqual([row.sub.endpoint, row.morning_on], [A, true]);
});
test('two signed-in phones: the other one still changes time and switches off, and does not take the address', async () => {
  start({ morning_minute: 1 });
  const p = await open(B);
  await p.syncMorning();
  assert.deepEqual([row.sub.endpoint, row.morning_on, row.morning_minute], [A, true, 480]);
  g.cfg = { restPush: false, morningReminder: false };
  await p.saveAccountPush();
  assert.deepEqual([row.sub.endpoint, row.morning_on, row.rest_enabled], [A, false, false]);
  g.cfg = { restPush: true, morningReminder: true };
  await p.saveAccountPush(); // switched on again from B: B gets the morning reminder
  assert.deepEqual([row.sub.endpoint, row.morning_on], [B, true]);
});
