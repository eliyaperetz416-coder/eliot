-- 053: the day names of a shared weekly plan have no invisible or direction characters (security nightly 2026-12-25, OUR DESIGN).
-- update_plan only cut "n" to 30 characters, so a right-to-left override or zero-width characters reached the other crew
-- members and could make a name read differently from what it says. The name now goes through clean_chat like chat and
-- nicknames, line breaks and runs of spaces become one space, and plans already stored are cleaned too.
-- (The other shared texts of update_plan are already limited by a pattern: the kind, exercise ids and dates.)
-- update_plan is patched from its LIVE definition (after 012 and 051). Safe to run more than once.
-- Emoji stay whole (🏋️‍♂️ 👨‍👩‍👧 ❤️): clean_chat (unchanged) removes U+200D and U+FE0F, so the ones that are part of an emoji are
-- held as line break + j / v while it runs. No other line break is left in the text at that point (they became spaces first),
-- so nothing typed can pose as a held joiner. ep = Extended_Pictographic (Unicode), the same test the app uses.
create or replace function app_private.clean_plan_name(p text) returns text language sql immutable set search_path = '' as $f$
  with c as (select '\u00a9\u00ae\u203c\u2049\u2122\u2139\u2194-\u2199\u21a9-\u21aa\u231a-\u231b\u2328\u23cf\u23e9-\u23f3\u23f8-\u23fa\u24c2\u25aa-\u25ab\u25b6\u25c0\u25fb-\u25fe\u2600-\u2604\u260e\u2611\u2614-\u2615\u2618\u261d\u2620\u2622-\u2623\u2626\u262a\u262e-\u262f\u2638-\u263a\u2640\u2642\u2648-\u2653\u265f-\u2660\u2663\u2665-\u2666\u2668\u267b\u267e-\u267f\u2692-\u2697\u2699\u269b-\u269c\u26a0-\u26a1\u26a7\u26aa-\u26ab\u26b0-\u26b1\u26bd-\u26be\u26c4-\u26c5\u26c8\u26ce-\u26cf\u26d1\u26d3-\u26d4\u26e9-\u26ea\u26f0-\u26f5\u26f7-\u26fa\u26fd\u2702\u2705\u2708-\u270d\u270f\u2712\u2714\u2716\u271d\u2721\u2728\u2733-\u2734\u2744\u2747\u274c\u274e\u2753-\u2755\u2757\u2763-\u2764\u2795-\u2797\u27a1\u27b0\u27bf\u2934-\u2935\u2b05-\u2b07\u2b1b-\u2b1c\u2b50\u2b55\u3030\u303d\u3297\u3299\U0001f004\U0001f02c-\U0001f02f\U0001f094-\U0001f09f\U0001f0af-\U0001f0b0\U0001f0c0\U0001f0cf-\U0001f0d0\U0001f0f6-\U0001f0ff\U0001f170-\U0001f171\U0001f17e-\U0001f17f\U0001f18e\U0001f191-\U0001f19a\U0001f1ae-\U0001f1e5\U0001f201-\U0001f20f\U0001f21a\U0001f22f\U0001f232-\U0001f23a\U0001f23c-\U0001f23f\U0001f249-\U0001f25f\U0001f266-\U0001f321\U0001f324-\U0001f393\U0001f396-\U0001f397\U0001f399-\U0001f39b\U0001f39e-\U0001f3f0\U0001f3f3-\U0001f3f5\U0001f3f7-\U0001f3fa\U0001f400-\U0001f4fd\U0001f4ff-\U0001f53d\U0001f549-\U0001f54e\U0001f550-\U0001f567\U0001f56f-\U0001f570\U0001f573-\U0001f57a\U0001f587\U0001f58a-\U0001f58d\U0001f590\U0001f595-\U0001f596\U0001f5a4-\U0001f5a5\U0001f5a8\U0001f5b1-\U0001f5b2\U0001f5bc\U0001f5c2-\U0001f5c4\U0001f5d1-\U0001f5d3\U0001f5dc-\U0001f5de\U0001f5e1\U0001f5e3\U0001f5e8\U0001f5ef\U0001f5f3\U0001f5fa-\U0001f64f\U0001f680-\U0001f6c5\U0001f6cb-\U0001f6d2\U0001f6d5-\U0001f6e5\U0001f6e9\U0001f6eb-\U0001f6f0\U0001f6f3-\U0001f6ff\U0001f7da-\U0001f7ff\U0001f80c-\U0001f80f\U0001f848-\U0001f84f\U0001f85a-\U0001f85f\U0001f888-\U0001f88f\U0001f8ae-\U0001f8af\U0001f8bc-\U0001f8bf\U0001f8c2-\U0001f8cf\U0001f8d9-\U0001f8ff\U0001f90c-\U0001f93a\U0001f93c-\U0001f945\U0001f947-\U0001f9ff\U0001fa58-\U0001fa5f\U0001fa6e-\U0001faff\U0001fc00-\U0001fffd'::text as ep),
  spaced as (select regexp_replace(left(coalesce(p, ''), 200), '[\t\n\u000b\f\r\u0085\u2028\u2029]', ' ', 'g') as t),
  fe0f as (select regexp_replace(regexp_replace(t, '([' || ep || '])\uFE0F', E'\\1\nv', 'g'),
                                 '([#*0-9])\uFE0F(?=\u20E3)', E'\\1\nv', 'g') as t from spaced, c),
  zwj as (select regexp_replace(t, '([' || ep || '\U0001F3FB-\U0001F3FF](?:\nv)?)\u200D(?=[' || ep || '])', E'\\1\nj', 'g') as t from fe0f, c),
  cleaned as (select replace(replace(app_private.clean_chat(t), E'\nv', U&'\FE0F'), E'\nj', U&'\200D') as t from zwj)
  -- the cut to 30 characters may end on a joiner: drop it
  select btrim(rtrim(left(btrim(regexp_replace(t, '\s+', ' ', 'g')), 30), U&'\200D')) from cleaned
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
