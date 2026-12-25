// Security nightly 2026-12-25 (j): after A signs out, B (who switched the language first) must never get A's data or crew token.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { otherAccount, snapshotHash } from '../src/core/sync.mjs';

const A = { profile: { name: 'Alice' }, workouts: [{ id: 'w1' }], crew: { token: 'a' }, settings: { lang: 'en' } };
const lastHash = snapshotHash(A);
const toggled = { ...A, settings: { lang: 'he' } };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('clean sign-out: another account wipes even after a language change', () => {
  assert.equal(otherAccount({ cleanOut: true, lastHash, data: toggled }), 'wipe');
});
test('no sign-out (expired session): unchanged data is wiped, unsaved changes block', () => {
  assert.equal(otherAccount({ lastHash, data: A }), 'wipe');
  assert.equal(otherAccount({ lastHash, data: toggled }), 'block');
  assert.equal(otherAccount({ lastHash, data: A, draft: { id: 'd' } }), 'block');
  assert.equal(otherAccount({ lastHash: null, data: A }), 'block');
  assert.equal(otherAccount({ lastHash: null, data: { profile: null, workouts: [], crew: { token: 'a' } } }), 'block');
  assert.equal(otherAccount({ lastHash: null, data: { profile: null, workouts: [] } }), 'wipe');
});
test('the owner is checked before the data or the crew token is read', () => {
  const src = read('src/main.js');
  const claim = src.indexOf('await claimPhone(session)');
  assert.ok(claim > 0 && claim < src.indexOf('await initStore()') && claim < src.indexOf('await initCrew()'));
});
test('sign-out marks itself clean only after the sync, and signing back in clears the mark', () => {
  const s = read('src/ui/settings.js');
  const sync = s.indexOf("(await syncNow()) !== 'ok'"), mark = s.indexOf('await markCleanSignOut()');
  assert.ok(sync > 0 && mark > sync && s.indexOf('await signOut()', mark) > mark);
  assert.match(read('src/ui/sync.js'), /patchMeta\(\{ userId: s\.user\.id, cleanOut: false \}\)/);
});
test('the blocking screen has its texts in he, he-f and en', () => {
  const [he, en, hef] = ['he', 'en', 'he-f'].map((l) => JSON.parse(read(`src/data/i18n/${l}.json`)));
  for (const k of Object.keys(en).filter((x) => x.startsWith('otheracct.'))) assert.ok(he[k], k);
  assert.equal(Object.keys(en).filter((x) => x.startsWith('otheracct.')).length, 6);
  assert.ok(hef['otheracct.body']);
});
