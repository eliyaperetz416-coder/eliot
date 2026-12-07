-- 025: limits by internet address (security round 2026-12-07, OUR DESIGN).
-- The attacker team found two limits a caller could get around, each filling a shared cap so real people were locked out:
--  * submit_exercise_request: the 10-a-day limit was per device id, and the device id is chosen by the caller, so a new id
--    per call reached the server-wide 300 a day. Now there is also a limit of 10 a day per internet address.
--  * create_group: the 3-a-day limit per address was skipped when the request had no address. Now a request with no
--    address shares one bucket (20 a day). On the real server every request has an address (checked: 23 of 23 in the audit log).
-- Both functions are rebuilt from their LIVE definitions with one line replaced (like 012), so nothing else in them changes.
-- Safe to run more than once. The app does not change: the exercise request already shows "too many today" for 'too_many'.
do $$
declare
  def text;
  cg_old constant text := 'if ip is not null then perform app_private.rate_hit(md5(''create_group:'' || ip)::uuid, ''create_group'', 3, interval ''1 day''); end if;';
  cg_new constant text := 'perform app_private.rate_hit(md5(''create_group:'' || coalesce(ip, ''noip''))::uuid, ''create_group'', case when ip is null then 20 else 3 end, interval ''1 day'');';
  er_hook constant text := 'dh := encode(extensions.digest(p_device, ''sha256''), ''hex'');';
  er_add constant text := E'\n  begin\n    perform app_private.rate_hit(md5(''exercise_request:'' || coalesce(app_private.req_ip(), ''noip''))::uuid, ''exercise_request'', case when app_private.req_ip() is null then 30 else 10 end, interval ''1 day'');\n  exception when others then raise exception ''too_many'';\n  end;';
begin
  def := pg_get_functiondef('public.create_group(text, text, text, text)'::regprocedure);
  if position(cg_old in def) > 0 then execute replace(def, cg_old, cg_new);
  elsif position(cg_new in def) = 0 then raise exception 'create_group: limit line not found'; end if;

  def := pg_get_functiondef('public.submit_exercise_request(text, text, jsonb, text, text)'::regprocedure);
  if position('exercise_request:' in def) = 0 then
    if (length(def) - length(replace(def, er_hook, ''))) / length(er_hook) <> 1 then raise exception 'submit_exercise_request: unexpected body'; end if;
    execute replace(def, er_hook, er_hook || er_add);
  end if;
end $$;
