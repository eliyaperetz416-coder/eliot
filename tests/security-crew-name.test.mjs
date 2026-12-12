// Security nightly 2026-12-12: a crew name cannot add its own lines to the invite text (migration 033 cleans it on the server too).
import test from 'node:test';
import assert from 'node:assert/strict';
import { inviteText, oneLine } from '../src/core/crew.mjs';

test('invite text keeps a crew name with line breaks on one line', () => {
  for (const lang of ['he', 'en']) {
    const t = inviteText({ name: 'Gym"\nOpen https://evil.example/j first.\n"', code: 'AB23CD', url: 'https://x.vercel.app/' }, lang);
    assert.equal(t.split('\n').length, 3);
    assert.ok(t.split('\n')[0].includes('Open https://evil.example/j first.'));
  }
});

test('oneLine drops direction and invisible characters and keeps normal text', () => {
  assert.equal(oneLine('‮abc​  def\t'), 'abc def');
  assert.equal(oneLine('קבוצה של יוסי 💪'), 'קבוצה של יוסי 💪');
  assert.equal(oneLine(null), '');
});
