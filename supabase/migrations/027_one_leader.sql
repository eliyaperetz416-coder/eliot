-- 027: a crew always has one leader (security nightly 2026-12-09, OUR DESIGN).
-- The attacker team found that two make_leader calls sent by the leader at the same moment, to two different members,
-- both went through: member_of read the leader's row without a lock, so the second call never saw that its caller had just
-- handed the lead away, and the crew ended up with two leaders (both with every leader power).
-- Now each call locks the caller's row and checks again that the caller is still an active leader; the second call waits for
-- the first and then fails with 'not_leader'. Both overloads are rebuilt from their LIVE definition with the check line
-- replaced (like 012 and 026). Safe to run more than once.
do $$
declare
  f regprocedure;
  def text;
  hook constant text := 'if not m.is_leader then raise exception ''not_leader''; end if;';
  fix constant text := 'select * into m from public.members where id = m.id for update; if not found or not m.is_leader or not m.active then raise exception ''not_leader''; end if;';
begin
  foreach f in array array['public.make_leader(text, uuid)'::regprocedure, 'public.make_leader(text, uuid, boolean)'::regprocedure] loop
    def := pg_get_functiondef(f);
    if position('for update' in def) > 0 then continue; end if;
    if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception '%: leader check not found', f; end if;
    execute replace(def, hook, fix);
  end loop;
end $$;
