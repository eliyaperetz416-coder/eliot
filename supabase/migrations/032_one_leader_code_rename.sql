-- 032: changing the invite code and renaming the crew also wait their turn (security nightly 2026-12-12, OUR DESIGN).
-- The attacker team showed that a leader who leaves the crew (or hands it over) and at the same moment asks for a new invite
-- code could still change the code after they had left: new_code and rename_group trusted an old "is leader" read.
-- 030 fixed this for make_leader, kick_member and leave_group. Now new_code and rename_group take the same lock per crew,
-- read the caller again and check they are still an active leader before changing anything.
-- Both functions are rebuilt from their LIVE definition with lines added after member_of (like 027 and 030).
-- Safe to run more than once.
do $$
declare
  f regprocedure;
  def text;
  hook constant text := 'm := app_private.member_of(p_token);';
  add constant text := ' perform pg_advisory_xact_lock(hashtext(''lead:'' || m.group_id::text)); select * into m from public.members where id = m.id; if not found or not m.active then raise exception ''not_member''; end if;';
begin
  foreach f in array array['public.new_code(text)'::regprocedure, 'public.rename_group(text, text)'::regprocedure] loop
    def := pg_get_functiondef(f);
    if position('''lead:''' in def) > 0 then continue; end if;
    if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception '%: member_of line not found', f; end if;
    execute replace(def, hook, hook || add);
  end loop;
end $$;
