-- 030: kicking, handing over and leaving happen one at a time in a crew (security nightly 2026-12-11, OUR DESIGN).
-- The attacker team showed that the leader's make_leader(X) and kick_member(X) sent at the same moment could leave a crew
-- with no active leader: the kick still trusted an old "is leader" read and removed the new leader, and nobody could manage
-- the crew any more. 027 locked only make_leader against itself. Now make_leader, kick_member and leave_group each take one
-- lock per crew and read the caller again before deciding, so these calls run one after the other and each sees the result of
-- the one before. All five functions are rebuilt from their LIVE definition with lines added after member_of (like 027).
-- Safe to run more than once.
do $$
declare
  f regprocedure;
  def text;
  hook constant text := 'm := app_private.member_of(p_token);';
  add constant text := ' perform pg_advisory_xact_lock(hashtext(''lead:'' || m.group_id::text)); select * into m from public.members where id = m.id; if not found or not m.active then raise exception ''not_member''; end if;';
begin
  foreach f in array array['public.make_leader(text, uuid)'::regprocedure, 'public.make_leader(text, uuid, boolean)'::regprocedure,
                           'public.kick_member(text, uuid)'::regprocedure, 'public.kick_member(text, uuid, boolean)'::regprocedure,
                           'public.leave_group(text)'::regprocedure] loop
    def := pg_get_functiondef(f);
    if position('''lead:''' in def) > 0 then continue; end if;
    if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception '%: member_of line not found', f; end if;
    execute replace(def, hook, hook || add);
  end loop;
end $$;
