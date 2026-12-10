-- 029: the "2 returns a month" limit holds under parallel calls (security nightly 2026-12-10, OUR DESIGN).
-- The attacker team sent 8 record_return calls at the same moment at 1 return used: all saw the same count and up to
-- 6 returns were saved in one month. Now each call locks the member's row first, so parallel calls wait their turn and
-- count again. record_return is rebuilt from its LIVE definition with one line added after member_of (like 012/026/027).
-- Safe to run more than once.
do $$
declare
  def text;
  hook constant text := 'm := app_private.member_of(p_token);';
begin
  def := pg_get_functiondef('public.record_return(text)'::regprocedure);
  if position('for update' in def) > 0 then return; end if;
  if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception 'record_return: member_of line not found'; end if;
  execute replace(def, hook, hook || ' perform 1 from public.members where id = m.id for update;');
end $$;
