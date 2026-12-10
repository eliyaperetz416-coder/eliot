// Security nightly 2026-12-10: one chat message that cannot wrap (emoji joined by U+200D) must not widen the chat for everyone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the chat column cannot grow wider than the screen', () => {
  const css = readFileSync(new URL('../src/styles/components.css', import.meta.url), 'utf8');
  assert.match(css, /\.crew-feed \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /\.crew-msg \{[^}]*min-width: 0;[^}]*overflow: hidden/);
});
