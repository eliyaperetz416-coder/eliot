-- 026: a limit on joining a crew (security round 2026-12-08, OUR DESIGN).
-- The attacker team found that every crew limit is per member (the chat's 1.5 s gap, rate_hit), and join_group had none,
-- so someone who knows a crew's code could join, post, leave and join again with a new key, 200 times in a fraction of a
-- second: 200 chat messages (each a push to the whole crew) and rows that never go away.
-- Now: at most 10 joins in an hour from one internet address, and at most 30 joins of one crew in an hour from everyone together
-- (requests with no address share one bucket of 30). A real crew is far below this (a crew holds at most 20). The app already shows "Slow down a
-- little." for 'too_fast'. join_group is rebuilt from its LIVE definition with lines added after the lock (like 012).
-- Safe to run more than once.
do $$
declare
  def text;
  hook constant text := 'perform pg_advisory_xact_lock(hashtext(''join:'' || g.id::text));';
  add constant text := E'\n  if (select count(*) from public.members where group_id = g.id and joined_at > now() - interval ''1 hour'') >= 30 then raise exception ''too_fast''; end if;\n  perform app_private.rate_hit(md5(''join_group:'' || coalesce(app_private.req_ip(), ''noip''))::uuid, ''join_group'', case when app_private.req_ip() is null then 30 else 10 end, interval ''1 hour'');';
begin
  def := pg_get_functiondef('public.join_group(text, text, text)'::regprocedure);
  if position('join_group:' in def) > 0 then return; end if;
  if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception 'join_group: lock line not found'; end if;
  execute replace(def, hook, hook || add);
end $$;
