-- 045: joining a crew and the only leader leaving can no longer leave a crew with no leader (security nightly 2026-12-18, OUR DESIGN).
-- The attacker team found that join_group took the lock 'join:<crew>' while leave_group, kick_member, make_leader, new_code and
-- rename_group take 'lead:<crew>'. A join and the only leader's leave at the same moment did not wait for each other, so the
-- crew ended with an active member and NO leader (nobody could kick, rename or promote again).
-- Now join_group also takes 'lead:<crew>' (right after the crew lookup, before 'join:<crew>'). No other function takes the 'join:'
-- lock, so the order lead -> join cannot deadlock. After the locks, if the crew has no active leader the joiner becomes the leader.
-- Also a one-time guarded heal: any crew with active members but no active leader gets its oldest active member as leader.
-- join_group is rebuilt from its LIVE definition (like 026). Safe to run more than once.
do $$
declare
  f constant regprocedure := 'public.join_group(text, text, text)'::regprocedure;
  def text;
  hook1 constant text := 'perform pg_advisory_xact_lock(hashtext(''join:'' || g.id::text));';
  fix1 constant text := 'perform pg_advisory_xact_lock(hashtext(''lead:'' || g.id::text)); perform pg_advisory_xact_lock(hashtext(''join:'' || g.id::text));';
  hook2 constant text := 'insert into public.members (group_id, token_hash, nickname) values (g.id, encode(extensions.digest(p_token, ''sha256''), ''hex''), nick) returning * into m;';
  fix2 constant text := 'insert into public.members (group_id, token_hash, nickname, is_leader) values (g.id, encode(extensions.digest(p_token, ''sha256''), ''hex''), nick, not exists (select 1 from public.members x where x.group_id = g.id and x.active and x.is_leader)) returning * into m;';
begin
  def := pg_get_functiondef(f);
  if position('''lead:''' in def) = 0 then
    if (length(def) - length(replace(def, hook1, ''))) / length(hook1) <> 1 then raise exception 'join_group: lock line not found'; end if;
    if (length(def) - length(replace(def, hook2, ''))) / length(hook2) <> 1 then raise exception 'join_group: insert line not found'; end if;
    execute replace(replace(def, hook1, fix1), hook2, fix2);
  end if;
end $$;

-- one-time heal (guarded: only crews that have active members and no active leader)
update public.members m set is_leader = true
where m.active
  and m.id = (select o.id from public.members o where o.group_id = m.group_id and o.active order by o.joined_at, o.id limit 1)
  and not exists (select 1 from public.members l where l.group_id = m.group_id and l.active and l.is_leader);
