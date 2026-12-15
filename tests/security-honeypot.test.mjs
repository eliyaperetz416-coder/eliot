// Honeypots (Elia 14.12, OUR DESIGN): the canary key in supabase/.env.example must be the one the decoy function in
// migration 035 watches for, and no real code may ever use it or call a decoy function.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('the canary key in .env.example is the one migration 035 watches', () => {
  const key = read('supabase/.env.example').match(/ADMIN_EXPORT_KEY=(dmgd-adm-[0-9a-f]{32})/)?.[1];
  assert.ok(key, 'canary key missing from supabase/.env.example');
  assert.ok(read('supabase/migrations/035_honeypots.sql').includes(`'${key}'`));
});

function walk(dir, out = []) {
  for (const e of readdirSync(new URL(dir, root), { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.git')) continue;
    if (e.isDirectory()) walk(`${dir}${e.name}/`, out); else if (/\.(js|mjs|html|ts)$/.test(e.name)) out.push(`${dir}${e.name}`);
  }
  return out;
}
test('the app never uses the canary key or calls a decoy function', () => {
  const decoys = /admin_export_users|get_service_key|list_all_groups|admin_reset|debug_dump|dmgd-adm-/;
  for (const f of [...walk('src/'), ...walk('supabase/functions/'), 'sw.js']) assert.ok(!decoys.test(read(f)), `${f} mentions a decoy`);
});

test('the morning report storage figure uses the same limit as the app', async () => {
  const { MAX_SYNC_BYTES } = await import('../src/core/sync.mjs');
  assert.ok(read('supabase/migrations/036_report_storage.sql').includes(`/ ${MAX_SYNC_BYTES})`), 'migration 036 must divide by MAX_SYNC_BYTES');
});

test('a decoy over its rate limit answers at once: the sleep comes after the limit check', () => {
  const body = read('supabase/migrations/035_honeypots.sql').split('function app_private.trap_hit')[1].split('revoke all')[0];
  const limit = body.indexOf('if recent >= 10 then return; end if;');
  const sleep = body.indexOf('pg_sleep');
  assert.ok(limit > 0 && sleep > limit, 'pg_sleep must come after the over-limit return');
  assert.equal(body.split('pg_sleep').length - 1, 1, 'exactly one sleep');
});
