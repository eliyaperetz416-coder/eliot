import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFeedback, feedbackError, FEEDBACK_MAX } from '../src/core/feedback.mjs';

test('feedback needs text, trims and limits it', () => {
  assert.equal(buildFeedback({ kind: 'bug', text: '   ' }).ok, false);
  const r = buildFeedback({ kind: 'idea', text: '  dark mode please ' }, { version: '1.54.0', screen: 'settings', lang: 'en' });
  assert.ok(r.ok);
  assert.deepEqual(r.value, { kind: 'idea', body: 'dark mode please', version: '1.54.0', screen: 'settings', lang: 'en' });
  assert.equal(buildFeedback({ kind: 'bug', text: 'x'.repeat(FEEDBACK_MAX + 50) }).value.body.length, FEEDBACK_MAX);
});

test('unknown kind becomes other; version and screen are cleaned', () => {
  const r = buildFeedback({ kind: 'hack', text: 'hi' }, { version: '1.5<script>', screen: 'Crash!<b>', lang: 'fr' });
  assert.equal(r.value.kind, 'other');
  assert.equal(r.value.version, '1.5');
  assert.equal(r.value.screen, 'rashb');
  assert.equal(r.value.lang, 'he');
});

test('server errors map to the texts the screen shows', () => {
  assert.equal(feedbackError('too_many'), 'too_many');
  assert.equal(feedbackError('server_full'), 'server_full');
  assert.equal(feedbackError('http_500'), 'offline');
  assert.equal(feedbackError(undefined), 'offline');
  const he = JSON.parse(readFileSync(new URL('../src/data/i18n/he.json', import.meta.url)));
  const en = JSON.parse(readFileSync(new URL('../src/data/i18n/en.json', import.meta.url)));
  for (const k of ['offline', 'too_many', 'server_full', 'empty']) { assert.ok(he[`fb.err.${k}`]); assert.ok(en[`fb.err.${k}`]); }
});
