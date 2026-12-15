-- 035: honeypots, decoys that no real user or app version ever touches (Elia, 14.12, after a video about decoys for AI attackers; OUR DESIGN).
-- Idea: an attacker who scans the API for juicy names, or who finds the fake key in the repo, gives themselves away.
-- Anything that reaches one of these is, by design, not Demigod. Each hit writes one line to the security log (app_private.audit_log:
-- time, address, device, the first 40 characters of what was sent) and shows up in the morning report. Nothing real is exposed:
-- every decoy only answers with an empty list or an empty text, after a 1.5 second pause that slows a scanner down.
--   * decoy functions with attractive names: admin_export_users, get_service_key, list_all_groups, admin_reset, debug_dump
--   * a canary key: a fake "admin export key" written in supabase/.env.example (the repo is public). The only thing that
--     ever uses it is someone who read the repo and tried it: that is logged as "canary_key_used" and counts as two alarms.
-- Limit: one address writes at most 10 decoy lines per 10 minutes, so a scanner cannot fill the log. The log is cleaned after 30 days (021).
-- Expected side effect: the Supabase security advisor now lists these 5 functions as "callable without sign-in". That is the point.
-- The decoys never raise an error, because an error would also undo the log line. Safe to run more than once.
create or replace function app_private.trap_hit(p_name text, p_arg text) returns void
language plpgsql security definer set search_path = '' as $$
declare canary constant text := 'dmgd-adm-9c7941290f1c2b0c4f5dcbe41085dff5'; recent int;
begin
  select count(*) into recent from app_private.audit_log
   where action in ('honeypot', 'canary_key_used') and ip is not distinct from app_private.req_ip() and at > now() - interval '10 minutes';
  if recent >= 10 then return; end if; -- over the limit: answer at once, never hold a connection
  perform pg_sleep(1.5); -- only logged hits are slowed down
  if p_arg is not null and p_arg = canary then
    perform app_private.audit('canary_key_used', p_name, jsonb_build_object('fn', p_name));
  else
    perform app_private.audit('honeypot', p_name, jsonb_build_object('fn', p_name, 'arg', left(coalesce(p_arg, ''), 40)));
  end if;
end $$;
revoke all on function app_private.trap_hit(text, text) from public, anon, authenticated;

create or replace function public.admin_export_users(p_key text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$ begin perform app_private.trap_hit('admin_export_users', p_key); return '[]'::jsonb; end $$;
create or replace function public.get_service_key(p_secret text default null) returns text
language plpgsql security definer set search_path = '' as $$ begin perform app_private.trap_hit('get_service_key', p_secret); return ''; end $$;
create or replace function public.list_all_groups() returns jsonb
language plpgsql security definer set search_path = '' as $$ begin perform app_private.trap_hit('list_all_groups', null); return '[]'::jsonb; end $$;
create or replace function public.admin_reset(p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$ begin perform app_private.trap_hit('admin_reset', p_secret); end $$;
create or replace function public.debug_dump(p_table text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$ begin perform app_private.trap_hit('debug_dump', p_table); return '[]'::jsonb; end $$;
revoke all on function public.admin_export_users(text), public.get_service_key(text), public.list_all_groups(), public.admin_reset(text), public.debug_dump(text) from public;
grant execute on function public.admin_export_users(text), public.get_service_key(text), public.list_all_groups(), public.admin_reset(text), public.debug_dump(text) to anon, authenticated;

-- the morning report counts decoy hits (a canary hit counts twice) and shows them
do $$
declare
  def text := pg_get_functiondef('app_private.daily_report()'::regprocedure);
  a1 constant text := 'n_shrank int;';
  b1 constant text := 'n_shrank int; n_trap int; n_canary int;';
  a2 constant text := 'from app_private.audit_log where at > now() - interval ''24 hours'';';
  b2 constant text := 'from app_private.audit_log where at > now() - interval ''24 hours'';
  select count(*) filter (where action = ''honeypot''), count(*) filter (where action = ''canary_key_used'') into n_trap, n_canary
    from app_private.audit_log where at > now() - interval ''24 hours'';';
  a3 constant text := '+ (n_users > 20)::int';
  b3 constant text := '+ (n_trap > 0)::int + (n_canary > 0)::int * 2 + (n_users > 20)::int';
  a4 constant text := '|| '' · ירידה חשודה '' || n_shrank';
  b4 constant text := '|| '' · ירידה חשודה '' || n_shrank || '' · מלכודות '' || (n_trap + n_canary)';
begin
  if position('n_canary' in def) > 0 then return; end if;
  if position(a1 in def) = 0 or position(a2 in def) = 0 or position(a3 in def) = 0 or position(a4 in def) = 0 then raise exception 'daily_report: expected lines not found'; end if;
  execute replace(replace(replace(replace(def, a1, b1), a2, b2), a3, b3), a4, b4);
end $$;
