-- 053: the day names of a shared weekly plan have no invisible or direction characters (security nightly 2026-12-25, OUR DESIGN).
-- update_plan only cut "n" to 30 characters, so a right-to-left override or zero-width characters reached the other crew
-- members and could make a name read differently from what it says. The name now goes through clean_chat like chat and
-- nicknames, line breaks and runs of spaces become one space, and plans already stored are cleaned too.
-- (The other shared texts of update_plan are already limited by a pattern: the kind, exercise ids and dates.)
-- update_plan is patched from its LIVE definition (after 012 and 051). Safe to run more than once.
create or replace function app_private.clean_plan_name(p text) returns text language sql immutable set search_path = '' as $f$
  select btrim(left(btrim(regexp_replace(app_private.clean_chat(left(coalesce(p, ''), 200)), '\s+', ' ', 'g')), 30))
$f$;
revoke all on function app_private.clean_plan_name(text) from public, anon, authenticated;

do $$
declare
  f constant regprocedure := 'public.update_plan(text, jsonb)'::regprocedure;
  def text := pg_get_functiondef(f);
  old constant text := 'left(coalesce(e ->> ''n'', ''''), 30)';
begin
  if position('app_private.clean_plan_name' in def) > 0 then return; end if;
  if (length(def) - length(replace(def, old, ''))) / length(old) <> 1 then raise exception 'update_plan: name expression not found'; end if;
  execute replace(def, old, 'app_private.clean_plan_name(e ->> ''n'')');
end $$;

-- Plans already stored. A day is a list of items (older plans: one item). Only rows that really change are written.
with cleaned as (
  select m.id, jsonb_set(m.plan, '{days}', coalesce((
    select jsonb_object_agg(d.key, case jsonb_typeof(d.value)
      when 'array' then coalesce((select jsonb_agg(case when i.v ->> 'n' is null then i.v else jsonb_set(i.v, '{n}', to_jsonb(app_private.clean_plan_name(i.v ->> 'n'))) end order by i.o)
                                  from jsonb_array_elements(d.value) with ordinality i(v, o)), '[]'::jsonb)
      else case when d.value ->> 'n' is null then d.value else jsonb_set(d.value, '{n}', to_jsonb(app_private.clean_plan_name(d.value ->> 'n'))) end
    end) from jsonb_each(m.plan -> 'days') d), '{}'::jsonb)) as plan
  from public.members m
  where jsonb_typeof(m.plan -> 'days') = 'object'
)
update public.members m set plan = c.plan from cleaned c where c.id = m.id and m.plan is distinct from c.plan;
