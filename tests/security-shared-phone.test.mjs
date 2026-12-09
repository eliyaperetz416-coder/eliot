// Security nightly 2026-12-09: on a shared phone, a second account must never see the first one's data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('switching account wipes the phone and reloads before anything else runs', () => {
  const src = readFileSync(new URL('../src/ui/sync.js', import.meta.url), 'utf8');
  const i = src.indexOf('another account signed in on this phone');
  assert.ok(i > 0);
  const branch = src.slice(i, src.indexOf('\n  }', i));
  const wipe = branch.indexOf('resetAll()'), reload = branch.indexOf('location.reload()');
  assert.ok(wipe > 0 && reload > wipe, 'resetAll then reload');
  assert.ok(!/collectData\(\)/.test(branch.slice(reload)), 'nothing from memory is used after the wipe');
});
