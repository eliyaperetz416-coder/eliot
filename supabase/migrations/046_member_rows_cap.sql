-- 046: a crew can no longer collect member rows without end (security nightly 2026-12-19, OUR DESIGN). STACKED on 045 (join/leave lock):
-- join_group here is rebuilt from the 045 result, so 045 must be applied first.
-- The attacker team found that leave_group only soft-deletes (active = false), so join_group + leave_group cycled 9 times an hour
-- from one address (inside every rate limit) leaves permanent inactive rows in public.members (and member_history rows after
-- update_stats), with no lifetime bound.
-- Now: (a) join_group first prunes this crew's inactive members that were last seen and joined more than 30 days ago, then refuses
-- ('too_many_joins') when the crew still holds 100 or more member rows in total (active + inactive); (b) the daily cleanup deletes
-- inactive members older than 30 days in every crew. Only public.members is deleted from; the child rows go by the existing foreign keys:
-- push_subs, crew_gifts, crew_returns, member_history = ON DELETE CASCADE (no orphans); messages.member_id = ON DELETE SET NULL
-- (an old chat message stays, with its saved nickname). Active members are never touched. Safe to run more than once.
do $$
declare
  f constant regprocedure := 'public.join_group(text, text, text)'::regprocedure;
  def text;
  hook constant text := E'  if (select count(*) from public.members where group_id = g.id and active) >= 20 then raise exception ''group_full''; end if;\n';
  add constant text := E'  delete from public.members where group_id = g.id and not active and last_seen_at < now() - interval ''30 days'' and joined_at < now() - interval ''30 days'';\n  if (select count(*) from public.members where group_id = g.id) >= 100 then raise exception ''too_many_joins''; end if;\n';
begin
  def := pg_get_functiondef(f);
  if position('too_many_joins' in def) = 0 then
    if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception 'join_group: group_full line not found'; end if;
    execute replace(def, hook, hook || add);
  end if;
end $$;

do $$
declare
  f constant regprocedure := 'app_private.daily_cleanup()'::regprocedure;
  def text;
  hook constant text := E'  if array_length(gone, 1) is null then return; end if;\n';
  add constant text := E'  -- OUR DESIGN 046: inactive (left or removed) members older than 30 days; children go by the foreign keys, active members stay\n  delete from public.members where not active and last_seen_at < now() - interval ''30 days'' and joined_at < now() - interval ''30 days'';\n';
begin
  def := pg_get_functiondef(f);
  if position('OUR DESIGN 046' in def) = 0 then
    if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception 'daily_cleanup: return line not found'; end if;
    execute replace(def, hook, add || hook);
  end if;
end $$;

revoke all on function app_private.daily_cleanup() from public, anon, authenticated;
