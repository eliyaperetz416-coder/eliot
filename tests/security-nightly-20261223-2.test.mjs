// Security nightly 2026-12-23 (D, B): migration 051 folds more look-alike nicknames, trims rate_hits, caps update_stats / update_plan size.
// Checks the migration text; the behaviour (loop over U+0250-02AF and U+1D00-1D7F, repro, caps) was run on a lab Postgres.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const sql = readFileSync(new URL('../supabase/migrations/051_more_lookalike_nicks_and_size_caps.sql', import.meta.url), 'utf8');
test('051: nick_fold maps the reported look-alikes and is wired into nick_key once', () => {
  const m = sql.match(/translate\(regexp_replace\(p[^\n]*\n\s*'([^']*)',\n\s*'([^']*)'\)/);
  assert.ok(m, 'translate map found');
  const [from, to] = [[...m[1]], [...m[2]]];
  assert.equal(from.length, to.length);
  assert.equal(new Set(from).size, from.length, 'no duplicate source characters');
  const map = new Map(from.map((c, i) => [c, to[i]]));
  for (const [c, a] of [['ɑ', 'a'], ['ɪ', 'i'], ['ᴏ', 'o'], ['ᴇ', 'e'], ['ꞁ', 'l'], ['օ', 'o'], ['ս', 'u'], ['ո', 'n'], ['ϳ', 'j'], ['ѵ', 'v'], ['к', 'k']]) assert.equal(map.get(c), a, c);
  for (const c of from) assert.ok(c.codePointAt(0) > 127 && /^[A-Za-z]$/.test(map.get(c)), c);
  assert.match(sql, /app_private\.nick_fold\(' \|\| hook/);
  assert.match(sql, /position\('app_private\.nick_fold' in def\) > 0 then return/);
});
test('051: ordinary names are not in the map (Hebrew, plain Latin, accented Latin)', () => {
  const m = sql.match(/translate\(regexp_replace\(p[^\n]*\n\s*'([^']*)'/);
  for (const c of 'אבגדהוזחטיכלמנסעפצקרשתabcdefghijklmnopqrstuvwxyzéèüöåøñ') assert.ok(!m[1].includes(c), c);
});
test('051: daily_cleanup trims rate_hits and keeps the 047 audit cap', () => {
  assert.match(sql, /delete from app_private\.rate_hits where window_start < now\(\) - interval ''2 days''/);
  assert.match(sql, /hook \|\| add/);
});
test('051: update_stats and update_plan refuse a big argument before any loop', () => {
  assert.match(sql, /pg_column_size\(p_stats\) > 8192 then raise exception ''bad_stats''/);
  assert.match(sql, /pg_column_size\(p_plan\) > 100000 then raise exception ''bad_plan''/);
  assert.match(sql, /OUR DESIGN 051/);
  assert.doesNotMatch(sql, /hc_|agenda_/);
});
