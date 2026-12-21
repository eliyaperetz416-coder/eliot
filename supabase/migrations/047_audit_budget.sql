-- 047: the audit log can no longer be grown without limit by one account (nightly 2026-12-21, attacker B).
-- OUR DESIGN 047: app_private.audit() keeps a budget of 20 rows per actor per action per day (honeypot / canary_key_used: 200, they feed the
-- 07:31 owner report), skips everything else when the table is over 200,000 rows, audit_user_data logs data_new_app only for a real version
-- (n.n.n) and once per actor per day, daily_cleanup trims the table to the newest 200,000 rows. update_stats.recent w / r are clamped.
-- Backward compatible, safe to run twice, rebuilt from the live definitions.
create index if not exists audit_log_actor_action_at on app_private.audit_log (actor, action, at);

do $$
declare
  f constant regprocedure := 'app_private.audit(text, text, jsonb)'::regprocedure;
  def text;
  hook constant text := E'begin\n  insert into app_private.audit_log';
  add constant text := E'declare lim int := case when p_action in (''honeypot'', ''canary_key_used'') then 200 else 20 end;\nbegin\n  -- OUR DESIGN 047: per-actor-per-action daily budget + global size guard (decoy hits skip the global guard)\n  if lim = 20 and (select c.reltuples from pg_class c where c.oid = ''app_private.audit_log''::regclass) > 200000 then return; end if;\n  if (select count(*) from app_private.audit_log where actor is not distinct from left(p_actor, 80) and action = p_action and at > now() - interval ''1 day'') >= lim then return; end if;\n  insert into app_private.audit_log';
begin
  def := pg_get_functiondef(f);
  if position('OUR DESIGN 047' in def) = 0 then
    if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception 'audit: insert line not found'; end if;
    execute replace(def, hook, add);
  end if;
end $$;

do $$
declare
  f constant regprocedure := 'app_private.audit_user_data()'::regprocedure;
  def text;
  hook constant text := E'  if new.app_version is distinct from old.app_version then\n';
  add constant text := E'  if new.app_version is distinct from old.app_version\n     and left(new.app_version, 20) ~ ''^\\d+\\.\\d+\\.\\d+$''  -- OUR DESIGN 047: a real version only, once per actor per day\n     and not exists (select 1 from app_private.audit_log where actor = new.user_id::text and action = ''data_new_app'' and at > now() - interval ''1 day'') then\n';
begin
  def := pg_get_functiondef(f);
  if position('OUR DESIGN 047' in def) = 0 then
    if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception 'audit_user_data: version line not found'; end if;
    execute replace(def, hook, add);
  end if;
end $$;

do $$
declare
  f constant regprocedure := 'app_private.daily_cleanup()'::regprocedure;
  def text;
  hook constant text := E'  delete from app_private.audit_log where at < now() - interval ''30 days'';\n';
  add constant text := E'  -- OUR DESIGN 047: hard cap, the newest 200,000 audit rows stay\n  delete from app_private.audit_log where id in (select id from app_private.audit_log order by id desc offset 200000);\n';
begin
  def := pg_get_functiondef(f);
  if position('OUR DESIGN 047' in def) = 0 then
    if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception 'daily_cleanup: audit delete line not found'; end if;
    execute replace(def, hook, hook || add);
  end if;
end $$;

do $$
declare
  f constant regprocedure := 'public.update_stats(text, jsonb)'::regprocedure;
  def text;
  hook constant text := E'''w'', round((x ->> ''w'')::numeric, 1), ''r'', round((x ->> ''r'')::numeric)';
  add constant text := E'''w'', round(least(greatest((x ->> ''w'')::numeric, 0), 100000), 1), ''r'', round(least(greatest((x ->> ''r'')::numeric, 0), 3000))';
begin
  def := pg_get_functiondef(f);
  if position('least(greatest((x ->> ''w'')' in def) = 0 then
    if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception 'update_stats: recent line not found'; end if;
    execute replace(def, hook, add);
  end if;
end $$;

revoke all on function app_private.audit(text, text, jsonb) from public, anon, authenticated;
revoke all on function app_private.audit_user_data() from public, anon, authenticated;
revoke all on function app_private.daily_cleanup() from public, anon, authenticated;
